import { Types } from 'mongoose';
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
  async create(data: CreateInvitationRequest & { studioId: string }, role: InvitationRole = 'client'): Promise<Invitation> {
    const invitation = new InvitationModel({ ...data, role });
    const savedInvitation = await invitation.save();
    return this.documentToInvitation(savedInvitation);
  }

  async findById(id: string, studioId: string): Promise<Invitation | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    const invitation = await InvitationModel.findOne({ _id: id, studioId });
    return invitation ? this.documentToInvitation(invitation) : null;
  }

  async clientStudio(shootId: string): Promise<string | null> {
    const client = await InvitationModel.findOne({ shootId, ...withRole('client') }).select('studioId');
    return client?.studioId ?? null;
  }

  async findGuest(id: string, scope: { studioId: string } | { shootIds: string[] }): Promise<Invitation | null> {
    const filter = 'studioId' in scope ? scope : { shootId: { $in: scope.shootIds } };
    const guest = await InvitationModel.findOne({ _id: id, role: 'guest', ...filter });
    return guest ? this.documentToInvitation(guest) : null;
  }

  async list(query: InvitationQuery, studioId: string): Promise<Invitation[]> {
    const filter: Record<string, unknown> = { studioId };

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
    const invitation = await InvitationModel.findOne({ clientEmail }).sort({ createdAt: -1, _id: -1 });
    return invitation ? this.documentToInvitation(invitation) : null;
  }

  async findShootIds(clientEmail: string, role: InvitationRole, studioId: string): Promise<string[]> {
    return InvitationModel.distinct('shootId', { studioId, clientEmail, ...withRole(role) });
  }

  async findByShoot(shootId: string, role: InvitationRole, studioId: string): Promise<Invitation[]> {
    const invitations = await InvitationModel
      .find({ studioId, shootId, ...withRole(role) })
      .sort({ createdAt: -1 });
    return invitations.map((invitation) => this.documentToInvitation(invitation));
  }

  async update(id: string, data: Pick<Invitation, 'status'>, studioId: string): Promise<Invitation> {
    const updatedInvitation = await InvitationModel.findOneAndUpdate(
      { _id: id, studioId },
      { ...data, updatedAt: new Date() },
      { new: true }
    );
    
    if (updatedInvitation === null) {
      throw new Error('Invitation not found');
    }
    
    return this.documentToInvitation(updatedInvitation);
  }

  async delete(id: string, studioId: string): Promise<boolean> {
    const result = await InvitationModel.findOneAndDelete({ _id: id, studioId });
    return result !== null;
  }

  private documentToInvitation(doc: InvitationDocument): Invitation {
    return {
      id: doc._id.toString(),
      studioId: doc.studioId,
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