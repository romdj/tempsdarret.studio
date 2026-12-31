import { Schema, model, Document } from 'mongoose';
import crypto from 'crypto';
import { Shoot, ShootStatus } from '@tempsdarret/shared/schemas/shoot.schema';
import type { ShootEvent } from './shoots.events';

// Mongoose document interface that extends our Zod schema type
export interface IShootDocument extends Omit<Shoot, 'id'>, Document {
  id: string;
  /** Saved with the change they announce, and removed once published. */
  pendingEvents?: ShootEvent[];
}

const shootSchema = new Schema<IShootDocument>({
  id: {
    type: String,
    required: true,
    unique: true,
    match: /^shoot_[a-f0-9]{32}$/,
    index: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 100
  },
  clientEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    index: true
  },
  photographerId: {
    type: String,
    required: true,
    index: true
  },
  scheduledDate: {
    type: Date,
    default: null
  },
  location: {
    type: String,
    trim: true,
    maxlength: 500,
    default: null
  },
  language: {
    type: String,
    enum: ['fr', 'en'],
    default: 'fr'
  },
  status: {
    type: String,
    enum: ['planned', 'in_progress', 'completed', 'delivered', 'archived'] as ShootStatus[],
    default: 'planned',
    index: true
  },
  pendingEvents: {
    type: [Schema.Types.Mixed],
    default: undefined,
    select: false
  }
}, {
  timestamps: true,
  toJSON: {
    transform: function(_doc, ret): Record<string, unknown> {
      // id is already set, no need to reassign
      const result = ret as Record<string, unknown>;
      delete result['_id'];
      delete result['__v'];
      delete result['pendingEvents'];
      // Absent optional fields are stored as null; expose them as absent so the
      // serialized shoot matches the (optional, never-null) Shoot contract.
      if (result['scheduledDate'] === null) {
        delete result['scheduledDate'];
      }
      if (result['location'] === null) {
        delete result['location'];
      }
      return result;
    }
  }
});

// Indexes for common queries
shootSchema.index({ photographerId: 1, status: 1 });
shootSchema.index({ clientEmail: 1, status: 1 });
shootSchema.index({ createdAt: -1 });
shootSchema.index({ scheduledDate: 1 });
shootSchema.index({ 'pendingEvents.eventId': 1 }, { sparse: true });

// Middleware to ensure the ID is set before saving
shootSchema.pre('save', function(next) {
  if (this.isNew && (this.id === null || this.id === undefined || this.id === '')) {
    // This should not happen as ID is generated in the model, but safety check
    this.id = `shoot_${crypto.randomBytes(16).toString('hex')}`;
  }
  next();
});

export const ShootModel = model<IShootDocument>('Shoot', shootSchema);