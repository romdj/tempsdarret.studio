import { 
  Invitation, 
  InvitationRole,
  CreateInvitationRequest, 
  InvitationQuery 
} from '../shared/contracts/invites.dto';
import { InvitationModel, InvitationDocument } from '../shared/contracts/invites.mongoose';

// Invitations stored before guests existed carry no role
const withRole = (role: InvitationRole): Record<string, unknown> =>
  ({ role: role === 'guest' ? 'guest' : { $ne: 'guest' } });

export class InvitationRepository {
  async create(data: CreateInvitationRequest, role: InvitationRole = 'client'): Promise<Invitation> {
    const invitation = new InvitationModel({ ...data, role });
    const savedInvitation = await invitation.save();
    return this.documentToInvitation(savedInvitation);
  }

  async findById(id: string): Promise<Invitation | null> {
    const invitation = await InvitationModel.findById(id);
    return invitation ? this.documentToInvitation(invitation) : null;
  }

  async list(query: InvitationQuery): Promise<Invitation[]> {
    const filter: Record<string, unknown> = {};

    if (query.shootId) {
      filter['shootId'] = query.shootId;
    }
    if (query.status) {
      filter['status'] = query.status;
    }
    if (query.clientEmail) {
      filter['clientEmail'] = query.clientEmail;
    }

    const invitations = await InvitationModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(query.limit);

    return invitations.map(invitation => this.documentToInvitation(invitation));
  }

  async findLatest(clientEmail: string): Promise<Invitation | null> {
    const invitation = await InvitationModel.findOne({ clientEmail }).sort({ createdAt: -1 });
    return invitation ? this.documentToInvitation(invitation) : null;
  }

  async findShootIds(clientEmail: string, role: InvitationRole): Promise<string[]> {
    return InvitationModel.distinct('shootId', { clientEmail, ...withRole(role) });
  }

  async findByShoot(shootId: string, role: InvitationRole): Promise<Invitation[]> {
    const invitations = await InvitationModel
      .find({ shootId, ...withRole(role) })
      .sort({ createdAt: -1 });
    return invitations.map((invitation) => this.documentToInvitation(invitation));
  }

  async update(id: string, data: Partial<Invitation>): Promise<Invitation> {
    const updatedInvitation = await InvitationModel.findByIdAndUpdate(
      id,
      { ...data, updatedAt: new Date() },
      { new: true }
    );
    
    if (updatedInvitation === null) {
      throw new Error('Invitation not found');
    }
    
    return this.documentToInvitation(updatedInvitation);
  }

  async delete(id: string): Promise<boolean> {
    const result = await InvitationModel.findByIdAndDelete(id);
    return result !== null;
  }

  async deleteClient(shootId: string, clientEmail: string): Promise<void> {
    await InvitationModel.deleteMany({ shootId, clientEmail, ...withRole('client') });
  }

  async deleteByShoot(shootId: string): Promise<void> {
    await InvitationModel.deleteMany({ shootId });
  }

  private documentToInvitation(doc: InvitationDocument): Invitation {
    return {
      id: doc._id.toString(),
      shootId: doc.shootId,
      clientEmail: doc.clientEmail,
      role: doc.role,
      shootTitle: doc.shootTitle,
      status: doc.status,
      sentAt: doc.sentAt,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    };
  }
}