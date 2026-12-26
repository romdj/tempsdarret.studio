import { Schema, model, Document, Types } from 'mongoose';
import { z } from 'zod';
import { Invitation, MagicLink } from './invites.dto';

// Same rule as the request DTOs, so an address accepted by the API or an event
// can always be saved.
const isEmail = (value: string): boolean => z.string().email().safeParse(value).success;

// Invitation mongoose interface
export interface InvitationDocument extends Omit<Invitation, 'id' | 'createdAt' | 'updatedAt'>, Document {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// Magic link mongoose interface
export interface MagicLinkDocument extends Omit<MagicLink, 'id' | 'createdAt' | 'updatedAt'>, Document {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// Invitation schema
const invitationSchema = new Schema<InvitationDocument>({
  studioId: { type: String, required: true },
  shootId: {
    type: String,
    required: true,
    index: true
  },
  clientEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    validate: { validator: isEmail, message: 'Please enter a valid email' }
  },
  // Invitations made before guests existed have none: they are clients
  role: {
    type: String,
    enum: ['client', 'guest'],
    default: 'client',
    required: true
  },
  shootTitle: {
    type: String
  },
  status: {
    type: String,
    enum: ['pending', 'sent', 'expired', 'completed'],
    default: 'pending',
    required: true
  },
  sentAt: {
    type: Date
  }
}, {
  timestamps: true,
  toJSON: {
    transform: function(_doc, ret): Record<string, unknown> {
      ret.id = ret._id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (ret as any)._id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (ret as any).__v;
      return ret as Record<string, unknown>;
    }
  }
});

// Magic link schema
const magicLinkSchema = new Schema<MagicLinkDocument>({
  studioId: { type: String, required: true },
  token: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  // Absent for the photographer, whose link is not about one shoot
  shootId: {
    type: String,
    index: true
  },
  role: {
    type: String,
    enum: ['client', 'photographer'],
    required: true,
    default: 'client'
  },
  clientEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    validate: { validator: isEmail, message: 'Please enter a valid email' }
  },
  expiresAt: {
    type: Date,
    required: true,
    // Kept 30 days after expiry, so an old link can be reported as expired
    // ("ask for a new one") instead of unknown.
    index: { expireAfterSeconds: 30 * 24 * 60 * 60 }
  },
  isActive: {
    type: Boolean,
    required: true,
    default: true
  },
  accessCount: {
    type: Number,
    required: true,
    default: 0,
    min: 0
  },
  usedAt: {
    type: Date
  }
}, {
  timestamps: true,
  toJSON: {
    transform: function(_doc, ret): Record<string, unknown> {
      ret.id = ret._id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (ret as any)._id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (ret as any).__v;
      return ret as Record<string, unknown>;
    }
  }
});

// Indexes
invitationSchema.index({ studioId: 1, shootId: 1, clientEmail: 1 });
invitationSchema.index({ status: 1 });
invitationSchema.index({ createdAt: -1 });

magicLinkSchema.index({ studioId: 1, clientEmail: 1, createdAt: -1 }); // For rate limiting
magicLinkSchema.index({ isActive: 1, expiresAt: 1 }); // For cleanup queries

export const InvitationModel = model<InvitationDocument>('Invitation', invitationSchema);
export const MagicLinkModel = model<MagicLinkDocument>('MagicLink', magicLinkSchema);