/**
 * Email Service
 *
 * Writes transactional emails in reaction to domain events and puts them in the
 * queue that sends them (EmailQueue).
 * Templates are sourced from the CMS (via TemplateService); when the CMS has
 * no usable template for a given type a built-in fallback is used, so email
 * still sends without the CMS being seeded.
 */

import { randomUUID } from 'crypto';
import type { Language } from '@tempsdarret/shared/schemas/shoot.schema';
import { BUILT_IN_TEMPLATES } from '../templates/emails.js';
import { TemplateService } from './TemplateService.js';
import type { EmailQueue, QueueOptions } from './EmailQueue.js';
import {
  TemplateType,
  RenderedTemplate,
  NotificationMessage
} from '../shared/contracts/notifications.types.js';

export interface EmailParams extends QueueOptions {
  recipientEmail: string;
  language: Language;
  recipientName?: string;
  variables: Record<string, unknown>;
  shootId?: string;
}

export class EmailService {
  constructor(
    private readonly templateService: TemplateService,
    private readonly queue: Pick<EmailQueue, 'add'>
  ) {}

  /** Writes the email and saves it for sending. Resolves once it cannot be lost. */
  async queueEmail(type: TemplateType, params: EmailParams): Promise<void> {
    await this.queue.add(this.buildMessage(type, params, await this.render(type, params)), params);
  }

  private async render(type: TemplateType, { language, variables }: EmailParams): Promise<RenderedTemplate> {
    const template = await this.templateService.getTemplate(type, 'email', language);
    if (template) {
      try {
        return await this.templateService.renderTemplate(template, variables);
      } catch (error) {
        // A mistake in an edited template must not stop the email
        console.error(`The ${type} template (${language}) cannot be used, sending the built-in one:`, error);
      }
    }
    return this.templateService.renderTemplate(BUILT_IN_TEMPLATES[language][type], variables);
  }

  private buildMessage(
    type: TemplateType,
    params: EmailParams,
    rendered: RenderedTemplate
  ): NotificationMessage {
    const now = new Date();
    return {
      id: randomUUID(),
      channel: 'email',
      templateType: type,
      priority: 'normal',
      recipient: { email: params.recipientEmail, name: params.recipientName },
      content: {
        subject: rendered.subject,
        message: rendered.text,
        html: rendered.html
      },
      variables: params.variables,
      delivery: { status: 'queued', attempts: 0, maxAttempts: 3 },
      metadata: {
        shootId: params.shootId,
        correlationId: params.invitationId,
        sourceEvent: `${type}.notification`
      },
      createdAt: now,
      updatedAt: now
    };
  }
}
