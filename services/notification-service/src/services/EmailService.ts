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
import { archiveReadyTemplate } from '../payload/archive-ready.js';
import { TemplateService } from './TemplateService.js';
import type { EmailQueue, QueueOptions } from './EmailQueue.js';
import {
  NotificationTemplate,
  TemplateType,
  RenderedTemplate,
  NotificationMessage
} from '../shared/contracts/notifications.types.js';

export interface EmailParams extends QueueOptions {
  recipientEmail: string;
  recipientName?: string;
  variables: Record<string, unknown>;
  shootId?: string;
}

const FALLBACK_TEMPLATES: Record<TemplateType, { subject: string; text: string; html: string }> = {
  'magic-link': {
    subject: 'Access your {{eventName}} gallery',
    text: 'Hi {{clientName}},\n\nHere is your private link for {{eventName}}: {{magicLinkUrl}}\n\nIt works once, until {{formatDate expirationDate}}, and keeps you signed in on that device.',
    html: '<p>Hi {{clientName}},</p><p>Here is your private link for <strong>{{eventName}}</strong>.</p><p><a href="{{magicLinkUrl}}">Access your gallery</a></p><p>It works once, until {{formatDate expirationDate}}, and keeps you signed in on that device.</p>'
  },
  'guest-invitation': {
    subject: '{{invitedBy}} shared photos with you: {{eventName}}',
    text: 'Hello,\n\n{{invitedBy}} invites you to the private gallery {{eventName}}: {{magicLinkUrl}}\n\nThe link works once, until {{formatDate expirationDate}}, and keeps you signed in on that device.',
    html: '<p>Hello,</p><p>{{invitedBy}} invites you to the private gallery <strong>{{eventName}}</strong>.</p><p><a href="{{magicLinkUrl}}">See the gallery</a></p><p>The link works once, until {{formatDate expirationDate}}, and keeps you signed in on that device.</p>'
  },
  'photos-ready': {
    subject: 'Your {{eventName}} photos are ready',
    text: 'Hi {{clientName}},\n\nYour gallery for {{eventName}} is now available: {{galleryUrl}}',
    html: '<p>Hi {{clientName}},</p><p>Your gallery for <strong>{{eventName}}</strong> is now available.</p><p><a href="{{galleryUrl}}">View your photos</a></p>'
  },
  'archive-ready': archiveReadyTemplate,
  'shoot-update': {
    subject: 'Update on your {{eventName}} project',
    text: 'Hi {{clientName}},\n\n{{updateMessage}}',
    html: '<p>Hi {{clientName}},</p><p>{{updateMessage}}</p>'
  },
  reminder: {
    subject: 'Reminder: your {{eventName}} gallery access',
    text: 'Hi {{clientName}},\n\nThis is a reminder that your gallery link expires on {{formatDate expirationDate}}: {{magicLinkUrl}}',
    html: '<p>Hi {{clientName}},</p><p>Your gallery link expires on {{formatDate expirationDate}}.</p><p><a href="{{magicLinkUrl}}">Access your gallery</a></p>'
  },
  welcome: {
    subject: 'Welcome to Temps D’arrêt',
    text: 'Hi {{clientName}},\n\nWelcome! Your gallery is available at {{magicLinkUrl}}',
    html: '<p>Hi {{clientName}},</p><p>Welcome! <a href="{{magicLinkUrl}}">Access your gallery</a></p>'
  }
};

export class EmailService {
  constructor(
    private readonly templateService: TemplateService,
    private readonly queue: Pick<EmailQueue, 'add'>
  ) {}

  /** Writes the email and saves it for sending. Resolves once it cannot be lost. */
  async queueEmail(type: TemplateType, params: EmailParams): Promise<void> {
    await this.queue.add(this.buildMessage(type, params, await this.render(type, params.variables)), params);
  }

  private async render(type: TemplateType, variables: Record<string, unknown>): Promise<RenderedTemplate> {
    const template = await this.templateService.getTemplate(type, 'email');
    if (template) {
      try {
        return await this.templateService.renderTemplate(template, variables);
      } catch (error) {
        // A mistake in an edited template must not stop the email
        console.error(`The ${type} template cannot be used, sending the built-in one:`, error);
      }
    }
    return this.templateService.renderTemplate(this.fallbackTemplate(type), variables);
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

  private fallbackTemplate(type: TemplateType): NotificationTemplate {
    const content = FALLBACK_TEMPLATES[type];
    const now = new Date();
    return {
      id: `fallback-${type}`,
      name: `Fallback ${type}`,
      type,
      channel: 'email',
      templates: { subject: content.subject, text: content.text, html: content.html },
      variables: [],
      settings: {},
      isActive: true,
      language: 'en',
      createdAt: now,
      updatedAt: now
    };
  }
}
