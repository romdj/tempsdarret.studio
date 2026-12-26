import { findStudioByPhotographer } from '@tempsdarret/shared/config';
import { issueSession } from '@tempsdarret/shared/auth';
import {
  AuthResponse,
  MagicLinkErrorCode,
  MagicLinkValidationRequest
} from '../shared/contracts/invites.dto';
import { appConfig } from '../config/app.config';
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
    const studio = findStudioByPhotographer(email);
    const latest = studio ? null : await this.invitationRepository.findLatest(email);
    const studioId = studio?.id ?? latest?.studioId;
    if (!studioId) {
      return;
    }
    if (await this.magicLinkRepository.getRecentTokensCount(email, studioId) >= MAX_LINKS_PER_MINUTE) {
      return;
    }

    const { url, expiresAt } = await this.minter.mint(
      email,
      studio ? 'photographer' : 'client',
      studioId,
      latest?.shootId
    );
    await this.eventPublisher.publish('magic-links', {
      eventType: 'magic.link.requested',
      studioId,
      email,
      ...(latest && { shootId: latest.shootId, shootTitle: latest.shootTitle }),
      magicLinkUrl: url,
      expirationDate: expiresAt.toISOString(),
      timestamp: new Date().toISOString()
    });
  }

  /** Exchanges a link for a session. A link works once. */
  async validateMagicLink(request: MagicLinkValidationRequest): Promise<AuthResponse> {
    const hashedToken = hashMagicToken(request.token);
    const magicLink = await this.magicLinkRepository.consume(hashedToken, request.shootId);
    if (!magicLink) {
      throw await this.explainRefusal(hashedToken);
    }

    const { clientEmail, role, shootId } = magicLink;
    const studio = role === 'photographer' ? findStudioByPhotographer(clientEmail) : undefined;
    if (role === 'photographer' && !studio) {
      throw new MagicLinkError('INVALID', 'Invalid magic link');
    }

    await this.eventPublisher.publish('magic-links', {
      eventType: 'magic.link.used',
      magicLinkId: magicLink.id,
      shootId: magicLink.shootId,
      clientEmail: magicLink.clientEmail,
      timestamp: new Date().toISOString()
    });

    // The click proves the address, so it opens their shoots at this studio
    const [shootIds, guestShootIds] = role === 'client'
      ? await Promise.all([
        this.invitationRepository.findShootIds(clientEmail, 'client', magicLink.studioId),
        this.invitationRepository.findShootIds(clientEmail, 'guest', magicLink.studioId)
      ])
      : [[], []];
    // Guest access is not in the session: it can be withdrawn at any moment, so
    // the services that show photos look it up on each request
    const session = await issueSession(
      { email: clientEmail, role, shootIds, studioId: studio?.id },
      appConfig.sessionTtl
    );

    return { success: true, clientEmail, role, shootId, shootIds, guestShootIds, ...session };
  }

  private async explainRefusal(hashedToken: string): Promise<MagicLinkError> {
    const magicLink = await this.magicLinkRepository.findByToken(hashedToken);
    if (magicLink && !magicLink.isActive) {
      return magicLink.usedAt
        ? new MagicLinkError('USED', 'Magic link has already been used')
        : new MagicLinkError('REPLACED', 'A newer magic link has been sent');
    }
    if (magicLink && magicLink.expiresAt < new Date()) {
      return new MagicLinkError('EXPIRED', 'Magic link has expired');
    }
    return new MagicLinkError('INVALID', 'Invalid magic link');
  }
}
