import { z } from 'zod';
import { INFRA_DEFAULTS } from './services.js';

export interface Studio {
  id: string;
  name: string;
  siteUrl: string;
  photographerEmails: string[];
}

const studiosSchema = z.array(z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1),
  siteUrl: z.httpUrl(),
  photographerEmails: z.array(z.string().trim().toLowerCase().pipe(z.email()))
}));

export function getStudios(): Studio[] {
  const raw = process.env['STUDIOS'];
  if (!raw) {
    return [{
      id: 'tempsdarret',
      name: "Temps D'arrêt Studio",
      siteUrl: process.env['APP_BASE_URL'] ?? INFRA_DEFAULTS.appBaseUrl,
      photographerEmails: (process.env['STUDIO_EMAILS'] ?? '')
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    }];
  }

  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    throw new Error('STUDIOS must be a valid JSON array');
  }
  const result = studiosSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Invalid STUDIOS: ${result.error.message}`);
  }
  const ids = new Set<string>();
  const emails = new Set<string>();
  for (const studio of result.data) {
    if (ids.has(studio.id)) {
      throw new Error(`Duplicate studio id in STUDIOS: ${studio.id}`);
    }
    ids.add(studio.id);
    for (const email of new Set(studio.photographerEmails)) {
      if (emails.has(email)) {
        throw new Error(`Photographer belongs to multiple studios in STUDIOS: ${email}`);
      }
      emails.add(email);
    }
  }
  return result.data;
}

export const findStudio = (id: string): Studio | undefined =>
  getStudios().find((studio) => studio.id === id);

export const findStudioByPhotographer = (email: string): Studio | undefined =>
  getStudios().find((studio) => studio.photographerEmails.includes(email.trim().toLowerCase()));
