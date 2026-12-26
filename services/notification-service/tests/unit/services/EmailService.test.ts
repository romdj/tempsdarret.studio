import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { MockedObject } from 'vitest';
import { EmailService } from '../../../src/services/EmailService.js';
import { TemplateService } from '../../../src/services/TemplateService.js';
import type {
  NotificationTemplate,
  RenderedTemplate
} from '../../../src/shared/contracts/notifications.types.js';

const template = {
  id: 't1',
  name: 'Magic Link',
  type: 'magic-link',
  channel: 'email',
  templates: { subject: 'Access {{eventName}}', text: 'Hi {{clientName}}', html: '<p>{{magicLinkUrl}}</p>' },
  variables: [],
  settings: {},
  isActive: true,
  language: 'en',
  createdAt: new Date(),
  updatedAt: new Date()
} as NotificationTemplate;

const rendered: RenderedTemplate = {
  subject: 'Access Wedding',
  text: 'Hi Jane',
  html: '<p>https://app/auth/magic-link/tok</p>',
  variables: {}
};

describe('EmailService', () => {
  let templateService: MockedObject<TemplateService>;
  const add = vi.fn();
  let service: EmailService;
  const params = {
    recipientEmail: 'client@example.com',
    recipientName: 'Jane',
    language: 'fr' as const,
    variables: { clientName: 'Jane', eventName: 'Wedding', magicLinkUrl: 'https://app/auth/magic-link/tok' },
    shootId: 'shoot_1',
    invitationId: 'inv_1',
    uniqueBy: 'https://app/auth/magic-link/tok'
  };

  beforeEach(() => {
    add.mockReset();
    templateService = {
      getTemplate: vi.fn().mockResolvedValue(template),
      renderTemplate: vi.fn().mockResolvedValue(rendered)
    } as unknown as MockedObject<TemplateService>;
    service = new EmailService(templateService, { add });
  });

  it('renders the template and puts the email in the queue', async () => {
    await service.queueEmail('magic-link', params);

    expect(templateService.getTemplate).toHaveBeenCalledWith('magic-link', 'email', 'fr');
    expect(add).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        templateType: 'magic-link',
        recipient: { email: 'client@example.com', name: 'Jane' },
        content: { subject: 'Access Wedding', message: 'Hi Jane', html: '<p>https://app/auth/magic-link/tok</p>' },
        metadata: expect.objectContaining({ shootId: 'shoot_1', correlationId: 'inv_1' })
      }),
      expect.objectContaining({ uniqueBy: params.uniqueBy, invitationId: 'inv_1' })
    );
  });

  it('uses the built-in template when the CMS has none', async () => {
    templateService.getTemplate.mockResolvedValue(null);
    await service.queueEmail('magic-link', params);
    expect(templateService.renderTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'built-in-fr-magic-link' }), params.variables
    );
    expect(add).toHaveBeenCalledOnce();
  });

  it('uses the built-in template when the one in the CMS is broken', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    templateService.renderTemplate.mockRejectedValueOnce(new Error('Parse error'));
    await service.queueEmail('magic-link', params);
    expect(templateService.renderTemplate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'built-in-fr-magic-link' }), params.variables
    );
    expect(add).toHaveBeenCalledOnce();
  });
});
