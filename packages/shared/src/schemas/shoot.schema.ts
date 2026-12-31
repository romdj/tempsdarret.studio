import { z } from 'zod';
import { TimestampsSchema, ShootIdSchema, EmailSchema } from './base.schema.js';

// Maps directly to our TypeSpec ShootStatus enum
export const ShootStatusSchema = z.enum(['planned', 'in_progress', 'completed', 'delivered', 'archived']);

// The language of every email about a shoot. French is also what the website falls back to.
export const LanguageSchema = z.enum(['fr', 'en']);
export type Language = z.infer<typeof LanguageSchema>;

// Maps to our TypeSpec Shoot model
export const ShootSchema = z.object({
  id: ShootIdSchema,
  title: z.string().min(1).max(100),
  clientEmail: EmailSchema,
  photographerId: z.string(),
  scheduledDate: z.coerce.date().optional(),
  location: z.string().max(500).optional(),
  language: LanguageSchema,
  status: ShootStatusSchema
}).merge(TimestampsSchema);

// Maps to TypeSpec CreateShootRequest
export const CreateShootRequestSchema = z.object({
  title: z.string().min(1).max(100),
  // Sign-in looks addresses up in lower case
  clientEmail: EmailSchema.toLowerCase(),
  photographerId: z.string(),
  scheduledDate: z.coerce.date().optional(),
  location: z.string().max(500).optional(),
  language: LanguageSchema.default('fr')
});

// Maps to TypeSpec UpdateShootRequest
export const UpdateShootRequestSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  // Withdraws access from the previous address and invites the new one
  clientEmail: EmailSchema.toLowerCase().optional(),
  scheduledDate: z.coerce.date().optional(),
  location: z.string().max(500).optional(),
  language: LanguageSchema.optional(),
  status: ShootStatusSchema.optional()
});

// Maps to TypeSpec ShootQuery
export const ShootQuerySchema = z.object({
  photographerId: z.string().optional(),
  clientEmail: EmailSchema.optional(),
  status: ShootStatusSchema.optional(),
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional(),
  // Coerced because HTTP query parameters always arrive as strings.
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

// Type exports that match TypeSpec
export type Shoot = z.infer<typeof ShootSchema>;
export type CreateShootRequest = z.infer<typeof CreateShootRequestSchema>;
export type UpdateShootRequest = z.infer<typeof UpdateShootRequestSchema>;
export type ShootQuery = z.infer<typeof ShootQuerySchema>;
export type ShootStatus = z.infer<typeof ShootStatusSchema>;