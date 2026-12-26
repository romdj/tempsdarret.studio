import { createHash, randomBytes } from 'node:crypto';

/** 64-character hex token (ADR-003). Only ever leaves the service inside a link. */
export const generateMagicToken = (): string => randomBytes(32).toString('hex');

/** Tokens are stored and looked up by hash, never in clear text (ADR-003). */
export const hashMagicToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
