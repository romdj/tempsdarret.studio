/**
 * Resend.dev Email Repository Implementation
 * Handles email notifications using Resend service
 */

import { Resend, type CreateEmailOptions } from 'resend';
import {
  NotificationMessage,
  SendResult,
  DeliveryStatus,
  Attachment
} from '../../shared/contracts/notifications.types.js';
import { BaseNotificationRepository } from './NotificationRepository.js';

export interface ResendConfig {
  apiKey: string;
  defaultFromEmail: string;
  defaultFromName: string;
}

const SEND_TIMEOUT = 10_000;

/** The Resend client waits forever, which would hold up every other email. */
async function withTimeout<T>(sending: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(new Error('No answer from the email provider'), { code: 'ETIMEDOUT' })),
      SEND_TIMEOUT
    );
  });
  try {
    return await Promise.race([sending, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// What Resend refuses because of the email itself. Anything else (outage, quota,
// wrong API key, unverified domain) can be put right, so the email is kept.
const REFUSED_CONTENT = new Set([
  'invalid_parameter',
  'missing_required_field',
  'invalid_attachment',
  'security_error'
]);

export class EmailRepository extends BaseNotificationRepository {
  private readonly resend: Resend | null;
  private readonly config: ResendConfig;
  // Dry-run when no real API key is configured (local/test runs): the email is
  // logged and reported as simulated without calling Resend, so the notification
  // flow works end-to-end without a live email account.
  private readonly dryRun: boolean;

  constructor(config: ResendConfig) {
    super('email');
    this.config = config;
    this.dryRun = !config.apiKey || config.apiKey.trim() === '';
    this.resend = this.dryRun ? null : new Resend(config.apiKey);

    if (this.dryRun) {
      console.warn('📧 RESEND_API_KEY is not set: emails are only simulated, NOBODY RECEIVES THEM');
    } else {
      console.log('📧 Email repository initialized with Resend.dev');
    }
  }

  async send(message: NotificationMessage): Promise<SendResult> {
    // Handled before the generic validateMessage() check below so a missing
    // recipient email always surfaces this specific, non-retryable error
    // code rather than the generic one from the catch branch.
    if (!message.recipient.email) {
      return {
        success: false,
        error: {
          code: 'MISSING_EMAIL',
          message: 'Recipient email address is required',
          retryable: false,
        }
      };
    }

    // validateMessage() throws on channel mismatch etc.; send()'s contract is
    // to always resolve a SendResult (never reject), so any validation
    // failure is converted the same way provider errors are below.
    try {
      this.validateMessage(message);
    } catch (error) {
      return this.handleProviderError(error);
    }

    if (this.dryRun || !this.resend) {
      console.log(`📧 [dry-run] Would send ${message.templateType} email to ${message.recipient.email}`);
      if (message.templateType === 'archive-ready') {
        console.log(message.content.message);
      }
      return { success: true, simulated: true };
    }

    try {
      const emailData = this.prepareEmailData(message);

      console.log(`📧 Sending email to ${message.recipient.email} (${message.templateType})`);

      // The key makes Resend ignore an email it already accepted, when its
      // answer got lost and the email is tried again.
      const result = await withTimeout(this.resend.emails.send(emailData, { idempotencyKey: message.id }));

      if (result.error) {
        return this.handleProviderError(result.error);
      }

      return {
        success: true,
        messageId: result.data?.id,
      };

    } catch (error) {
      return this.handleProviderError(error);
    }
  }

  async getDeliveryStatus(messageId: string): Promise<DeliveryStatus> {
    if (this.dryRun || !this.resend) {
      return 'sent';
    }
    try {
      // Note: Resend doesn't provide a direct status endpoint in their current API
      // This would typically be implemented via webhooks
      // For now, we'll return a basic status

      const email = await this.resend.emails.get(messageId);
      
      if (email.error) {
        console.warn(`Failed to get email status for ${messageId}:`, email.error);
        return 'failed';
      }

      // Map Resend status to our internal status
      // This is a simplified mapping - Resend's actual status values may differ
      switch (email.data?.last_event) {
        case 'delivered':
          return 'delivered';
        case 'bounced':
          return 'bounced';
        default:
          return 'sent'; // Default to sent if we got a response
      }

    } catch (error) {
      console.error(`Error getting delivery status for ${messageId}:`, error);
      return 'failed';
    }
  }

  async updateDeliveryStatus(messageId: string, status: DeliveryStatus, details?: unknown): Promise<void> {
    // This would typically be called from webhook handlers
    // For now, we'll just log the status update
    console.log(`📧 Email ${messageId} status updated to: ${status}`, details);
    
    // In a production system, you'd update your database here
    // await this.updateMessageStatus(messageId, status, details);
  }

  protected override isRetryableError(error: unknown): boolean {
    const { name, statusCode, status } = error as { name?: string; statusCode?: number | null; status?: number };
    const code = statusCode ?? status;
    // 403 is a validation error about our domain, not about this email
    if (name === 'validation_error') {
      return code === 403;
    }
    return !(name && REFUSED_CONTENT.has(name)) && code !== 400;
  }

  private prepareEmailData(message: NotificationMessage): CreateEmailOptions {
    const recipientEmail = message.recipient.email;
    if (!recipientEmail) {
      throw new Error('Recipient email is required');
    }

    // Send from the app's verified sender; the reply goes to the
    // photographer, or to the visitor who used the contact form.
    const fromName = (message.variables.photographerName as string | undefined) ?? this.config.defaultFromName;
    const replyTo = (message.variables.replyTo ?? message.variables.photographerEmail) as string | undefined;

    const tags: { name: string; value: string }[] = [
      { name: 'template', value: message.templateType },
      { name: 'priority', value: message.priority },
    ];
    if (message.metadata.shootId) {
      tags.push({ name: 'shoot', value: message.metadata.shootId });
    }

    return {
      from: `${fromName} <${this.config.defaultFromEmail}>`,
      to: [recipientEmail],
      subject: message.content.subject ?? this.getDefaultSubject(message.templateType),
      html: message.content.html,
      text: message.content.message,
      headers: {
        'X-Notification-ID': message.id,
        'X-Template-Type': message.templateType,
        'X-Shoot-ID': message.metadata.shootId ?? '',
        'X-Correlation-ID': message.metadata.correlationId ?? '',
      },
      tags,
      ...(replyTo ? { replyTo } : {}),
      ...(message.content.attachments?.length
        ? { attachments: message.content.attachments.map(this.convertAttachment) }
        : {}),
    };
  }

  private convertAttachment(attachment: Attachment): { filename: string; content: string | Buffer; contentType: string } {
    return {
      filename: attachment.filename,
      content: attachment.content,
      contentType: attachment.contentType,
    };
  }

  private getDefaultSubject(templateType: string): string {
    const subjects = {
      'magic-link': '🔗 Access Your Photo Gallery',
      'guest-invitation': 'A gallery has been shared with you',
      'photos-ready': '📸 Your Photos Are Ready!',
      'archive-ready': 'Your ZIP is ready',
      'shoot-update': '📝 Project Update',
      'reminder': '⏰ Gallery Access Reminder',
      'welcome': '👋 Welcome to Your Gallery',
      'contact-request': 'Contact request',
    };

    return subjects[templateType as keyof typeof subjects] || 'Notification';
  }

  // Webhook handler for Resend delivery events
  async handleWebhook(event: { type: string; data?: { email_id?: string } }): Promise<void> {
    const { type, data } = event;
    
    if (!data?.email_id) {
      console.warn('Received webhook event without email_id');
      return;
    }

    let status: DeliveryStatus;
    
    switch (type) {
      case 'email.sent':
        status = 'sent';
        break;
      case 'email.delivered':
        status = 'delivered';
        break;
      case 'email.bounced':
        status = 'bounced';
        break;
      case 'email.complaint':
        status = 'failed';
        break;
      default:
        console.log(`Unhandled webhook event type: ${type}`);
        return;
    }

    await this.updateDeliveryStatus(data.email_id, status, data);
    
    // Publish delivery status event to Kafka
    // This would be handled by an EventPublisher service
    console.log(`📧 Email delivery event: ${data.email_id} -> ${status}`);
  }

  // Validate email configuration
  async validateConfiguration(): Promise<boolean> {
    if (this.dryRun || !this.resend) {
      return true;
    }
    try {
      // Test API key by attempting to list domains
      const domains = await this.resend.domains.list();
      
      if (domains.error) {
        console.error('Resend API key validation failed:', domains.error);
        return false;
      }

      console.log('📧 Resend configuration validated successfully');
      return true;

    } catch (error) {
      console.error('Failed to validate Resend configuration:', error);
      return false;
    }
  }

  // Get email statistics
  async getStats(): Promise<Record<string, unknown>> {
    try {
      // Note: This would require additional Resend API endpoints for analytics
      // For now, return basic info
      return {
        provider: 'resend',
        configured: true,
        defaultFrom: this.config.defaultFromEmail,
      };
    } catch (error) {
      console.error('Failed to get email stats:', error);
      return {
        provider: 'resend',
        configured: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}