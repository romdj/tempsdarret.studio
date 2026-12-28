import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { parseDuration } from '../config/duration.js';

/**
 * Who is making a request. A client may only see the shoots listed in
 * `shootIds`; a photographer may see everything.
 */
export const SessionSchema = z.object({
  /** One per device: it is what signing a device out refers to. */
  id: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['photographer', 'client']),
  shootIds: z.array(z.string())
});
export type Session = z.infer<typeof SessionSchema>;
export type NewSession = Omit<Session, 'id'>;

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

export const issueSession = async ({ email, role, shootIds }: NewSession, ttl: string): Promise<{
  sessionId: string;
  accessToken: string;
  expiresIn: number;
}> => {
  const expiresIn = Math.floor(parseDuration(ttl) / 1000);
  const sessionId = randomUUID();
  const accessToken = await new SignJWT({ email, role, shootIds })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti(sessionId)
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(secretKey());
  return { sessionId, accessToken, expiresIn };
};

/** Returns null for a token that is expired, tampered with or malformed. */
export const readSession = async (token: string): Promise<Session | null> => {
  const key = secretKey();
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
    return SessionSchema.parse({ ...payload, id: payload.jti });
  } catch {
    return null;
  }
};

export const canAccessShoot = (session: Session, shootId: string): boolean =>
  session.role === 'photographer' || session.shootIds.includes(shootId);
