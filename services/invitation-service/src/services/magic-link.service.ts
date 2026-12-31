import { issueSession } from '@tempsdarret/shared/auth';
import {
  AuthResponse,
  MagicLink,
  MagicLinkErrorCode,
  MagicLinkValidationRequest
} from '../shared/contracts/invites.dto';
import { appConfig } from '../config/app.config';
import { saveSession } from '../persistence/sessions';
import { findShoot } from '../persistence/shoots';
import { InvitationRepository } from '../persistence/invitation.repository';
import { MagicLinkRepository } from '../persistence/magic-link.repository';
import { EventPublisher } from '../shared/messaging/event-publisher';
import { hashMagicToken } from '../shared/utils/magic-token';
import { MagicLinkMinter, MAX_LINKS_PER_MINUTE } from './magic-link-minter';

export class MagicLinkError extends Error {
  constructor(readonly code: MagicLinkErrorCode, message: string) {
    super(message);
    this.name = 'MagicLinkError';
  }
}

const removedPhotographer = (link: MagicLink): boolean =>
  link.role === 'photographer' && !appConfig.studioEmails.includes(link.clientEmail);

export class MagicLinkService {
  private readonly minter: MagicLinkMinter;

  constructor(
    private readonly magicLinkRepository: MagicLinkRepository,
    private readonly invitationRepository: InvitationRepository,
    private readonly eventPublisher: EventPublisher
  ) {
    this.minter = new MagicLinkMinter(magicLinkRepository);
  }

  /**
   * Emails a fresh link to an address we know: a client with an invitation, or
   * the photographer. Unknown addresses are ignored without saying so, because
   * the caller must not learn who is a client.
   */
  async requestLink(requestedEmail: string): Promise<void> {
    const email = requestedEmail.toLowerCase();
    const isStudio = appConfig.studioEmails.includes(email);
    const latest = isStudio ? null : await this.invitationRepository.findLatest(email);
    if (!isStudio && !latest) {
      return;
    }
    if (await this.magicLinkRepository.getRecentTokensCount(email) >= MAX_LINKS_PER_MINUTE) {
      return;
    }

    const { url, expiresAt } = await this.minter.mint(
      email,
      isStudio ? 'photographer' : 'client',
      latest?.shootId
    );
    await this.eventPublisher.publish('magic-links', {
      eventType: 'magic.link.requested',
      email,
      ...(latest && {
        shootId: latest.shootId,
        shootTitle: latest.shootTitle,
        language: (await findShoot(latest.shootId))?.language
      }),
      magicLinkUrl: url,
      expirationDate: expiresAt.toISOString(),
      timestamp: new Date().toISOString()
    });
  }

  /** Exchanges a link for a session on this device. A link works once. */
  async validateMagicLink(request: MagicLinkValidationRequest, device = ''): Promise<AuthResponse> {
    const hashedToken = hashMagicToken(request.token);
    const magicLink = await this.magicLinkRepository.consume(hashedToken, request.shootId);
    if (!magicLink) {
      throw await this.explainRefusal(hashedToken);
    }
    if (removedPhotographer(magicLink)) {
      throw new MagicLinkError('INVALID', 'Invalid magic link');
    }

    await this.eventPublisher.publish('magic-links', {
      eventType: 'magic.link.used',
      magicLinkId: magicLink.id,
      shootId: magicLink.shootId,
      clientEmail: magicLink.clientEmail,
      timestamp: new Date().toISOString()
    });

    // The click proves the address, so it opens every shoot of that client
    const { clientEmail, role, shootId } = magicLink;
    const [shootIds, guestShootIds] = role === 'client'
      ? await Promise.all([
        this.invitationRepository.findShootIds(clientEmail, 'client'),
        this.invitationRepository.findShootIds(clientEmail, 'guest')
      ])
      : [[], []];
    // Guest access is not in the session: it can be withdrawn at any moment, so
    // the services that show photos look it up on each request
    const { sessionId, ...session } = await issueSession(
      { email: clientEmail, role, shootIds },
      appConfig.sessionTtl
    );
    const signedInAt = new Date();
    await saveSession({
      id: sessionId,
      email: clientEmail,
      device: device.slice(0, 300),
      shootIds,
      signedInAt,
      expiresAt: new Date(signedInAt.getTime() + session.expiresIn * 1000)
    });

    return { success: true, clientEmail, role, shootId, shootIds, guestShootIds, ...session };
  }

  private async explainRefusal(hashedToken: string): Promise<MagicLinkError> {
    const magicLink = await this.magicLinkRepository.findByToken(hashedToken);
    if (!magicLink || removedPhotographer(magicLink)) {
      return new MagicLinkError('INVALID', 'Invalid magic link');
    }
    if (!magicLink.isActive) {
      return magicLink.usedAt
        ? new MagicLinkError('USED', 'Magic link has already been used')
        : new MagicLinkError('REPLACED', 'A newer magic link has been sent');
    }
    if (magicLink.expiresAt < new Date()) {
      return new MagicLinkError('EXPIRED', 'Magic link has expired');
    }
    return new MagicLinkError('INVALID', 'Invalid magic link');
  }
}
