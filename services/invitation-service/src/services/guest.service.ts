import { ownsShoot, type Session } from '@tempsdarret/shared/auth';
import { findShoot } from '../persistence/shoots';
import { EventPublisher } from '../shared/messaging/event-publisher';
import { Guest, Invitation } from '../shared/contracts/invites.dto';
import { InvitationRepository } from '../persistence/invitation.repository';
import { MagicLinkRepository } from '../persistence/magic-link.repository';
import { MagicLinkMinter, MAX_LINKS_PER_MINUTE } from './magic-link-minter';

// Keeps the form from being used to send mail in bulk
const MAX_GUESTS_PER_SHOOT = 50;

export type GuestErrorCode =
  | 'SHOOT_NOT_FOUND' | 'ALREADY_CLIENT' | 'TOO_MANY_GUESTS' | 'TOO_MANY_EMAILS';

export class GuestError extends Error {
  constructor(readonly code: GuestErrorCode, message: string) {
    super(message);
    this.name = 'GuestError';
  }
}

/** Lets a client share their gallery with family and friends (scenario 3). */
export class GuestService {
  private readonly minter: MagicLinkMinter;

  constructor(
    private readonly invitationRepository: InvitationRepository,
    private readonly magicLinkRepository: MagicLinkRepository,
    private readonly eventPublisher: EventPublisher
  ) {
    this.minter = new MagicLinkMinter(magicLinkRepository);
  }

  async studioForShoot(session: Session, shootId: string): Promise<string | null> {
    if (session.role === 'client') {
      return session.shootIds.includes(shootId) ? this.invitationRepository.clientStudio(shootId) : null;
    }
    const shoot = session.studioId && await findShoot(shootId, session.studioId);
    return shoot && ownsShoot(session, { id: shootId, studioId: shoot.studioId }) ? shoot.studioId : null;
  }

  /** Invites a guest, or emails a fresh link to someone already invited. */
  async invite(shootId: string, email: string, invitedBy: string, studioId: string): Promise<Guest> {
    const [clients, guests] = await Promise.all([
      this.invitationRepository.findByShoot(shootId, 'client', studioId),
      this.invitationRepository.findByShoot(shootId, 'guest', studioId)
    ]);
    const existing = guests.find((guest) => guest.clientEmail === email);

    if (clients.length === 0) {
      throw new GuestError('SHOOT_NOT_FOUND', 'Shoot not found');
    }
    if (clients.some((client) => client.clientEmail === email)) {
      throw new GuestError('ALREADY_CLIENT', 'This person already has full access');
    }
    if (!existing && guests.length >= MAX_GUESTS_PER_SHOOT) {
      throw new GuestError('TOO_MANY_GUESTS', `A gallery can have ${MAX_GUESTS_PER_SHOOT} guests`);
    }
    if (await this.magicLinkRepository.getRecentTokensCount(email, studioId) >= MAX_LINKS_PER_MINUTE) {
      throw new GuestError('TOO_MANY_EMAILS', 'Wait a minute before emailing this person again');
    }

    const shootTitle = clients.find((client) => client.shootTitle)?.shootTitle;
    const invitation = existing ?? await this.invitationRepository.create(
      { studioId, shootId, clientEmail: email, status: 'pending', ...(shootTitle && { shootTitle }) },
      'guest'
    );
    const { url, expiresAt } = await this.minter.mint(email, 'client', studioId, shootId);

    await this.eventPublisher.publish('invitations', {
      eventType: 'guest.invited',
      studioId,
      invitationId: invitation.id,
      shootId,
      shootTitle,
      guestEmail: email,
      invitedBy,
      magicLinkUrl: url,
      expirationDate: expiresAt.toISOString(),
      timestamp: new Date().toISOString()
    });
    return toGuest(invitation);
  }

  async list(shootId: string, studioId: string): Promise<Guest[]> {
    return (await this.invitationRepository.findByShoot(shootId, 'guest', studioId)).map(toGuest);
  }

  async find(guestId: string, session: Session): Promise<Invitation | null> {
    if (session.role === 'client') {
      return this.invitationRepository.findGuest(guestId, { shootIds: session.shootIds });
    }
    if (!session.studioId) {
      return null;
    }
    const guest = await this.invitationRepository.findGuest(guestId, { studioId: session.studioId });
    return guest && await this.studioForShoot(session, guest.shootId) ? guest : null;
  }

  /** Withdraws access at once, including on devices already signed in. */
  async remove(guest: Invitation): Promise<void> {
    await this.magicLinkRepository.deactivatePrevious(guest.clientEmail, guest.studioId, guest.shootId);
    await this.eventPublisher.publish('invitations', {
      eventType: 'guest.removed',
      studioId: guest.studioId,
      shootId: guest.shootId,
      guestEmail: guest.clientEmail,
      timestamp: new Date().toISOString()
    });
    // Last, so a failure above leaves the guest listed and removable again
    await this.invitationRepository.delete(guest.id, guest.studioId);
  }
}

const toGuest = ({ id, shootId, clientEmail, createdAt }: Invitation): Guest =>
  ({ id, shootId, email: clientEmail, invitedAt: createdAt });
