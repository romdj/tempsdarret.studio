import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import type { EventPublisher } from '@tempsdarret/shared/messaging';
import type {
  NotificationMessage,
  NotificationRepository,
  SendResult,
  TemplateType
} from '../shared/contracts/notifications.types.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GIVE_UP_AFTER = 24 * HOUR;
const IDLE_CHECK = 30_000;
const LIST_LIMIT = 100;

export const EMAIL_STATUSES = ['pending', 'sent', 'failed', 'simulated'] as const;
/** `simulated`: no email provider is set up, so nobody received it. */
export type EmailStatus = typeof EMAIL_STATUSES[number];

export interface EmailRecord {
  id: string;
  recipient: string;
  type: TemplateType;
  shootId: string | null;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  nextAttemptAt: Date | null;
  sentAt: Date | null;
}

interface StoredEmail extends Omit<EmailRecord, 'id'> {
  _id: string;
  key: string;
  invitationId: string | null;
  giveUpAt: Date;
  linkExpiresAt: Date | null;
  providerMessageId: string | null;
  /** Holds a sign-in link, so it is removed once the email is sent. */
  message?: NotificationMessage;
}

export interface QueueOptions {
  /**
   * What makes this email different from any other to the same person. Kafka can
   * deliver an event twice, and the second one must not send a second email.
   */
  uniqueBy: string;
  linkExpiresAt?: string;
  /** Set for an invitation, whose outcome is announced as `invitation.sent`. */
  invitationId?: string;
}

/**
 * Emails wait in MongoDB until the provider accepts them, so neither a restart
 * nor a provider outage loses one. One worker sends them, one at a time.
 */
export class EmailQueue {
  private readonly rows = mongoose.connection.collection<StoredEmail>('emails');
  // Ids only, so an event that arrives late does not send an email about a deleted shoot
  private readonly deletedShoots = mongoose.connection.collection<{ _id: string }>('deleted-shoots');
  private stopped = true;
  private worker?: Promise<void>;
  private wake?: () => void;
  private changed = false;

  constructor(
    private readonly provider: Pick<NotificationRepository, 'send'>,
    private readonly events: Pick<EventPublisher, 'publish'>
  ) {}

  /** Call before the first `add`: the unique index is what refuses duplicates. */
  async start(): Promise<void> {
    await this.rows.createIndex({ key: 1 }, { unique: true });
    await this.rows.createIndex({ status: 1, nextAttemptAt: 1 });
    this.stopped = false;
    this.worker ??= this.run().finally(() => { this.worker = undefined; });
  }

  /** Waits for the email being sent. The others stay in the database. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.wake?.();
    await this.worker;
  }

  async add(message: NotificationMessage, options: QueueOptions): Promise<void> {
    const { shootId } = message.metadata;
    if (shootId !== undefined && await this.deletedShoots.findOne({ _id: shootId })) {
      return;
    }
    const recipient = message.recipient.email ?? '';
    const now = new Date();
    try {
      await this.rows.insertOne({
        _id: message.id,
        // Hashed because it is kept after sending and may contain a sign-in link
        key: createHash('sha256')
          .update(JSON.stringify([message.templateType, recipient, options.uniqueBy]))
          .digest('hex'),
        recipient,
        type: message.templateType,
        shootId: shootId ?? null,
        invitationId: options.invitationId ?? null,
        status: 'pending',
        attempts: 0,
        lastError: null,
        createdAt: now,
        nextAttemptAt: now,
        giveUpAt: new Date(now.getTime() + GIVE_UP_AFTER),
        linkExpiresAt: options.linkExpiresAt ? new Date(options.linkExpiresAt) : null,
        sentAt: null,
        providerMessageId: null,
        message
      }, { ignoreUndefined: true });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return;
      }
      throw error;
    }
    this.notify();
  }

  /** Deletes the emails of a deleted shoot, sent or not: they hold addresses and links. */
  async forgetShoot(shootId: string): Promise<void> {
    await this.deletedShoots.updateOne({ _id: shootId }, { $set: { _id: shootId } }, { upsert: true });
    await this.rows.deleteMany({ shootId });
  }

  async list(filter: { status?: EmailStatus; shootId?: string }): Promise<EmailRecord[]> {
    const rows = await this.rows
      .find({
        ...(filter.status && { status: filter.status }),
        ...(filter.shootId && { shootId: filter.shootId })
      })
      .sort({ createdAt: -1, _id: -1 })
      .limit(LIST_LIMIT)
      .toArray();
    return rows.map(toRecord);
  }

  /** Gives an email that did not reach anyone another 24 hours. */
  async retry(id: string): Promise<EmailRecord | 'NOT_FOUND' | 'NOT_FAILED' | 'LINK_EXPIRED'> {
    const now = new Date();
    const row = await this.rows.findOneAndUpdate(
      {
        _id: id,
        status: { $in: ['failed', 'simulated'] },
        $or: [{ linkExpiresAt: null }, { linkExpiresAt: { $gt: now } }]
      },
      {
        $set: {
          status: 'pending',
          attempts: 0,
          lastError: null,
          nextAttemptAt: now,
          giveUpAt: new Date(now.getTime() + GIVE_UP_AFTER)
        }
      },
      { returnDocument: 'after' }
    );
    if (row) {
      this.notify();
      return toRecord(row);
    }
    const existing = await this.rows.findOne({ _id: id });
    if (!existing) {
      return 'NOT_FOUND';
    }
    return existing.status === 'failed' || existing.status === 'simulated' ? 'LINK_EXPIRED' : 'NOT_FAILED';
  }

  private notify(): void {
    this.changed = true;
    this.wake?.();
  }

  private async run(): Promise<void> {
    while (!this.stopped) {
      this.changed = false;
      try {
        const row = await this.rows.findOne({ status: 'pending' }, { sort: { nextAttemptAt: 1 } });
        const wait = row?.nextAttemptAt ? row.nextAttemptAt.getTime() - Date.now() : IDLE_CHECK;
        if (row && wait <= 0) {
          await this.process(row);
        } else {
          await this.sleep(Math.min(wait, IDLE_CHECK));
        }
      } catch (error) {
        console.error('Email queue failed:', error instanceof Error ? error.message : String(error));
        // Not cut short by a new email: the database itself is in trouble
        this.changed = false;
        await this.sleep(5000);
      }
    }
  }

  private async process(row: mongoose.mongo.WithId<StoredEmail>): Promise<void> {
    if (row.linkExpiresAt && row.linkExpiresAt <= new Date()) {
      await this.finish(row, 'failed', { lastError: 'The link expired before the email could be sent' });
      return;
    }
    const result = await this.send(row);
    const attempts = row.attempts + 1;
    if (result.success) {
      const status = result.simulated ? 'simulated' : 'sent';
      await this.finish(row, status, {
        attempts,
        lastError: null,
        providerMessageId: result.messageId ?? null
      });
      return;
    }

    const lastError = `${result.error?.code ?? 'UNKNOWN'}: ${result.error?.message ?? ''}`;
    const next = new Date(Date.now() + Math.min(MINUTE * 2 ** row.attempts, HOUR));
    if (result.error?.retryable && next <= row.giveUpAt) {
      console.warn(`Email ${row._id} (${row.type}) will be tried again at ${next.toISOString()}: ${lastError}`);
      await this.rows.updateOne({ _id: row._id }, { $set: { attempts, lastError, nextAttemptAt: next } });
      return;
    }
    await this.finish(row, 'failed', { attempts, lastError });
  }

  private async send(row: StoredEmail): Promise<SendResult> {
    if (!row.message) {
      return { success: false, error: { code: 'NO_CONTENT', message: 'The email has no content', retryable: false } };
    }
    return this.provider.send(row.message);
  }

  private async finish(
    row: StoredEmail,
    status: Exclude<EmailStatus, 'pending'>,
    changes: Partial<StoredEmail>
  ): Promise<void> {
    if (status === 'failed') {
      console.error(`Email ${row._id} (${row.type}) failed for good: ${changes.lastError ?? ''}`);
    }
    // Announced first: a crash between the two repeats the announcement rather
    // than losing it, and the provider ignores the email it already has.
    if (row.invitationId) {
      await this.events.publish('notifications', {
        eventType: 'invitation.sent',
        invitationId: row.invitationId,
        email: row.recipient,
        shootId: row.shootId,
        sentAt: new Date().toISOString(),
        status
      }, row.invitationId);
    }
    await this.rows.updateOne({ _id: row._id }, {
      $set: { ...changes, status, nextAttemptAt: null, sentAt: status === 'sent' ? new Date() : null },
      ...(status === 'sent' && { $unset: { message: '' as const } })
    });
  }

  private async sleep(ms: number): Promise<void> {
    if (this.stopped || this.changed) {
      return;
    }
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, ms);
      this.wake = (): void => {
        clearTimeout(timer);
        resolve();
      };
    });
    this.wake = undefined;
  }
}

function toRecord(row: StoredEmail): EmailRecord {
  return {
    id: row._id,
    recipient: row.recipient,
    type: row.type,
    shootId: row.shootId,
    status: row.status,
    attempts: row.attempts,
    lastError: row.lastError,
    createdAt: row.createdAt,
    nextAttemptAt: row.nextAttemptAt,
    sentAt: row.sentAt
  };
}
