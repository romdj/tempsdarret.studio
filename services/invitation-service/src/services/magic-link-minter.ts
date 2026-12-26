import { parseDuration } from '@tempsdarret/shared/config';
import { appConfig } from '../config/app.config';
import { MagicLinkRepository } from '../persistence/magic-link.repository';
import { MagicLinkRole } from '../shared/contracts/invites.dto';
import { generateMagicToken, hashMagicToken } from '../shared/utils/magic-token';

// ADR-003: at most 3 links per minute for one address
export const MAX_LINKS_PER_MINUTE = 3;

export interface MintedLink {
  url: string;
  expiresAt: Date;
}

/**
 * The only place links are made, so every emailed link follows the same rules:
 * hashed at rest, one lifetime, and replacing the previous link for the same
 * person and shoot.
 */
export class MagicLinkMinter {
  constructor(private readonly magicLinkRepository: MagicLinkRepository) {}

  async mint(clientEmail: string, role: MagicLinkRole, shootId?: string): Promise<MintedLink> {
    await this.magicLinkRepository.deactivatePrevious(clientEmail, shootId);

    const token = generateMagicToken();
    const expiresAt = new Date(Date.now() + parseDuration(appConfig.invitationTtl));
    await this.magicLinkRepository.create({
      token: hashMagicToken(token),
      clientEmail,
      role,
      ...(shootId !== undefined && { shootId }),
      expiresAt,
      isActive: true,
      accessCount: 0
    });

    return { url: `${appConfig.appBaseUrl}/auth/magic-link/${token}`, expiresAt };
  }
}
