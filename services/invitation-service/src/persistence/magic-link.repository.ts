import { 
  MagicLink, 
  CreateMagicLinkRequest 
} from '../shared/contracts/invites.dto';
import { MagicLinkModel, MagicLinkDocument } from '../shared/contracts/invites.mongoose';

export class MagicLinkRepository {
  async create(data: CreateMagicLinkRequest): Promise<MagicLink> {
    const magicLink = new MagicLinkModel(data);
    const savedMagicLink = await magicLink.save();
    return this.documentToMagicLink(savedMagicLink);
  }

  async findById(id: string): Promise<MagicLink | null> {
    const magicLink = await MagicLinkModel.findById(id);
    return magicLink ? this.documentToMagicLink(magicLink) : null;
  }

  async findByToken(hashedToken: string): Promise<MagicLink | null> {
    const magicLink = await MagicLinkModel.findOne({ token: hashedToken });
    return magicLink ? this.documentToMagicLink(magicLink) : null;
  }

  async getRecentTokensCount(email: string): Promise<number> {
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    return MagicLinkModel.countDocuments({
      clientEmail: email,
      createdAt: { $gte: oneMinuteAgo }
    });
  }

  /**
   * Marks a usable link as used and returns it, in one step so that two clicks
   * at the same moment cannot both succeed.
   */
  async consume(hashedToken: string, shootId?: string): Promise<MagicLink | null> {
    const magicLink = await MagicLinkModel.findOneAndUpdate(
      {
        token: hashedToken,
        isActive: true,
        expiresAt: { $gt: new Date() },
        ...(shootId !== undefined && { shootId })
      },
      { isActive: false, usedAt: new Date(), $inc: { accessCount: 1 } },
      { new: true }
    );
    return magicLink ? this.documentToMagicLink(magicLink) : null;
  }

  async deactivatePrevious(clientEmail: string, shootId?: string): Promise<void> {
    await MagicLinkModel.updateMany(
      { clientEmail, shootId: shootId ?? null, isActive: true },
      { isActive: false }
    );
  }

  async deleteByShoot(shootId: string): Promise<void> {
    await MagicLinkModel.deleteMany({ shootId });
  }

  private documentToMagicLink(doc: MagicLinkDocument): MagicLink {
    return {
      id: doc._id.toString(),
      token: doc.token,
      shootId: doc.shootId,
      clientEmail: doc.clientEmail,
      role: doc.role,
      expiresAt: doc.expiresAt,
      isActive: doc.isActive,
      accessCount: doc.accessCount,
      usedAt: doc.usedAt,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    };
  }
}