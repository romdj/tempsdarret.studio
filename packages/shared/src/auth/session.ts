import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { parseDuration } from '../config/duration.js';

export const SessionSchema = z.object({
  email: z.string().email(),
  role: z.enum(['photographer', 'client']),
  studioId: z.string().optional(),
  shootIds: z.array(z.string())
}).refine((session) => session.role !== 'photographer' || !!session.studioId, {
  message: 'A photographer session requires a studioId'
});
export type Session = z.infer<typeof SessionSchema>;

const DEV_SECRET = 'dev-only-secret-never-used-in-production';

// Read on use, not on import, so a production service without a secret refuses
// to work instead of signing with a value anyone can find in the repository.
const secretKey = (): Uint8Array => {
  const secret = process.env['JWT_SECRET'];
  if (!secret && process.env['NODE_ENV'] === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  return new TextEncoder().encode(secret ?? DEV_SECRET);
};

/** Fails fast at startup when the signing secret is missing. */
export const assertAuthConfigured = (): void => {
  secretKey();
};

export const issueSession = async (session: Session, ttl: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> => {
  const expiresIn = Math.floor(parseDuration(ttl) / 1000);
  const accessToken = await new SignJWT(SessionSchema.parse(session))
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(secretKey());
  return { accessToken, expiresIn };
};

/** Returns null for a token that is expired, tampered with or malformed. */
export const readSession = async (token: string): Promise<Session | null> => {
  const key = secretKey();
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
    return SessionSchema.parse(payload);
  } catch {
    return null;
  }
};

export const canAccessShoot = (session: Session, shootId: string): boolean =>
  session.role === 'photographer' || session.shootIds.includes(shootId);

export const ownsShoot = (session: Session, shoot: { id: string; studioId: string }): boolean =>
  session.role === 'photographer'
    ? !!session.studioId && session.studioId === shoot.studioId
    : session.shootIds.includes(shoot.id);
