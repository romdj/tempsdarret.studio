import { z } from 'zod';
import { Schema, model, Document, Types } from 'mongoose';
import { User } from './users.dto';

// Same rule as the request DTOs, so an address accepted by the API or an event
// can always be saved.
const isEmail = (value: string): boolean => z.string().email().safeParse(value).success;

// Mongoose document interface
export interface UserDocument extends Omit<User, 'id' | 'createdAt' | 'updatedAt'>, Document {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// User mongoose schema
const userSchema = new Schema<UserDocument>({
  studioId: { type: String, required: true },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    validate: { validator: isEmail, message: 'Please enter a valid email' }
  },
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 100
  },
  role: {
    type: String,
    enum: ['photographer', 'client', 'guest'],
    required: true,
    default: 'client'
  },
  profilePictureUrl: {
    type: String,
    validate: {
      validator: function(v: string): boolean {
        return !v || /^https?:\/\/.+/.test(v);
      },
      message: 'Profile picture URL must be a valid URL'
    }
  },
  isActive: {
    type: Boolean,
    required: true,
    default: true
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

// Indexes for query performance
userSchema.index({ studioId: 1, email: 1 }, { unique: true });
userSchema.index({ role: 1 });
userSchema.index({ isActive: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ email: 1, role: 1 }); // Composite index for common queries
userSchema.index({ name: 'text', email: 'text' }); // Text search index

export const UserModel = model<UserDocument>('User', userSchema);