import { model, Schema } from 'mongoose';

/** A device that is signed in. Forgotten once its session has expired. */
export interface DeviceSession {
  id: string;
  email: string;
  /** The browser's user agent, for the page to turn into "Safari on iPhone". */
  device: string;
  /** The shoots it opens as their client. */
  shootIds: string[];
  signedInAt: Date;
  expiresAt: Date;
}

const SessionModel = model('DeviceSession', new Schema({
  _id: { type: String, required: true },
  email: { type: String, required: true, index: true },
  device: { type: String, default: '' },
  shootIds: { type: [String], default: [] },
  signedInAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } }
}, { versionKey: false }));

interface StoredSession extends Omit<DeviceSession, 'id'> { _id: string }

const toSession = ({ _id, email, device, shootIds, signedInAt, expiresAt }: StoredSession): DeviceSession =>
  ({ id: _id, email, device, shootIds, signedInAt, expiresAt });

export async function saveSession({ id, ...session }: DeviceSession): Promise<void> {
  await SessionModel.create({ _id: id, ...session });
}

export async function listSessions(email: string): Promise<DeviceSession[]> {
  // MongoDB removes expired entries about once a minute
  const sessions = await SessionModel
    .find({ email, expiresAt: { $gt: new Date() } })
    .sort({ signedInAt: -1 })
    .lean<StoredSession[]>();
  return sessions.map(toSession);
}

export async function findSession(id: string): Promise<DeviceSession | null> {
  const session = await SessionModel.findById(id).lean<StoredSession>();
  return session && toSession(session);
}

export async function removeSession(id: string): Promise<void> {
  await SessionModel.deleteOne({ _id: id });
}
