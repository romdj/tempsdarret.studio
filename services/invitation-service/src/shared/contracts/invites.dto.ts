import { z } from 'zod';

// Zod schemas for validation
export const InvitationStatusSchema = z.enum(['pending', 'sent', 'expired', 'completed']);
export type InvitationStatus = z.infer<typeof InvitationStatusSchema>;

// A guest is family or a friend the client shares their gallery with
export const InvitationRoleSchema = z.enum(['client', 'guest']);
export type InvitationRole = z.infer<typeof InvitationRoleSchema>;

export const InvitationSchema = z.object({
  id: z.string(),
  studioId: z.string().min(1),
  shootId: z.string(),
  // The person invited, client or guest
  clientEmail: z.string().email(),
  role: InvitationRoleSchema,
  shootTitle: z.string().optional(),
  status: InvitationStatusSchema,
  sentAt: z.date().optional(),
  createdAt: z.date(),
  updatedAt: z.date()
});
export type Invitation = z.infer<typeof InvitationSchema>;

export const MagicLinkRoleSchema = z.enum(['client', 'photographer']);
export type MagicLinkRole = z.infer<typeof MagicLinkRoleSchema>;

export const MagicLinkErrorCodeSchema = z.enum(['EXPIRED', 'USED', 'REPLACED', 'INVALID']);
export type MagicLinkErrorCode = z.infer<typeof MagicLinkErrorCodeSchema>;

export const MagicLinkSchema = z.object({
  id: z.string(),
  studioId: z.string().min(1),
  token: z.string(),
  shootId: z.string().optional(),
  clientEmail: z.string().email(),
  role: MagicLinkRoleSchema,
  expiresAt: z.date(),
  isActive: z.boolean(),
  accessCount: z.number().int().min(0),
  usedAt: z.date().optional(),
  createdAt: z.date(),
  updatedAt: z.date()
});
export type MagicLink = z.infer<typeof MagicLinkSchema>;

export const InviteGuestRequestSchema = z.object({
  shootId: z.string(),
  email: z.string().email().toLowerCase()
});
export type InviteGuestRequest = z.infer<typeof InviteGuestRequestSchema>;

export interface Guest {
  id: string;
  shootId: string;
  email: string;
  invitedAt: Date;
}

export const CreateInvitationRequestSchema = z.object({
  shootId: z.string(),
  clientEmail: z.string().email(),
  shootTitle: z.string().optional(),
  status: InvitationStatusSchema.default('pending')
});
export type CreateInvitationRequest = z.infer<typeof CreateInvitationRequestSchema>;

export const CreateMagicLinkRequestSchema = z.object({
  studioId: z.string().min(1),
  token: z.string(),
  shootId: z.string().optional(),
  clientEmail: z.string().email(),
  role: MagicLinkRoleSchema,
  expiresAt: z.date(),
  isActive: z.boolean(),
  accessCount: z.number().int().min(0).default(0)
});
export type CreateMagicLinkRequest = z.infer<typeof CreateMagicLinkRequestSchema>;

export const SendInvitationRequestSchema = z.object({
  message: z.string().optional()
});
export type SendInvitationRequest = z.infer<typeof SendInvitationRequestSchema>;

export const InvitationQuerySchema = z.object({
  shootId: z.string().optional(),
  status: InvitationStatusSchema.optional(),
  clientEmail: z.string().email().optional(),
  limit: z.coerce.number().int().positive().max(100).default(20)
});
export type InvitationQuery = z.infer<typeof InvitationQuerySchema>;

export const MagicLinkRequestSchema = z.object({
  email: z.string().email()
});
export type MagicLinkRequest = z.infer<typeof MagicLinkRequestSchema>;

export const MagicLinkValidationRequestSchema = z.object({
  token: z.string(),
  shootId: z.string().optional()
});
export type MagicLinkValidationRequest = z.infer<typeof MagicLinkValidationRequestSchema>;

export const AuthResponseSchema = z.object({
  success: z.boolean(),
  clientEmail: z.string().email(),
  role: MagicLinkRoleSchema,
  shootId: z.string().optional(),
  // Their own shoots, and those someone shared with them
  shootIds: z.array(z.string()),
  guestShootIds: z.array(z.string()),
  accessToken: z.string(),
  expiresIn: z.number().int().positive()
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;