/**
 * Seed Templates for Payload CMS (v3, Local API — see ADR-031)
 * Creates default notification templates for photography business
 *
 * Standalone script, run via `pnpm run payload:seed` (tsx). Not imported
 * elsewhere, so it initializes its own Payload instance and runs itself.
 */

import { getPayload, type Payload } from 'payload';
import { BUILT_IN_TEMPLATES } from '../templates/emails.js';
import config from './payload.config.js';

/* eslint-disable max-lines-per-function, max-lines, max-len */
export const seedTemplates = async (): Promise<void> => {
  console.log('📦 Seeding default notification templates...');
  const payload = await getPayload({ config });

  try {
    // Check if templates already exist
    const existingTemplates = await payload.find({
      collection: 'notification-templates',
      limit: 1,
    });

    if (existingTemplates.docs.length > 0) {
      console.log('Templates already exist, skipping seed');
      return;
    }

    // The built-in emails, as a starting point to edit
    const templates = Object.values(BUILT_IN_TEMPLATES).flatMap((byType) =>
      Object.values(byType).map(({ name, type, channel, language, isActive, templates: content }) => ({
        name, type, channel, language, isActive, priority: 10, templates: content
      }))
    );

    // Create templates
    for (const templateData of templates) {
      await payload.create({
        collection: 'notification-templates',
        data: templateData,
      });
    }

    console.log(`✅ Created ${templates.length} default templates`);

    // Seed template variables
    await seedTemplateVariables(payload);

  } catch (error) {
    console.error('❌ Failed to seed templates:', error);
    throw error;
  }
};

const seedTemplateVariables = async (payload: Payload): Promise<void> => {
  console.log('📦 Seeding template variables...');

  const variables = [
    {
      name: 'clientName',
      displayName: 'Client Name',
      description: 'Full name of the client',
      type: 'string',
      category: 'client',
      required: true,
      examples: [
        { value: 'Sarah Johnson', description: 'Full name format' },
        { value: 'Mr. & Mrs. Smith', description: 'Couple format' },
      ],
    },
    {
      name: 'eventName',
      displayName: 'Event Name',
      description: 'Name or description of the photography event',
      type: 'string',
      category: 'shoot',
      required: true,
      examples: [
        { value: 'Wedding Photography', description: 'Wedding shoot' },
        { value: 'Family Portrait Session', description: 'Portrait shoot' },
        { value: 'Corporate Headshots', description: 'Business shoot' },
      ],
    },
    {
      name: 'photographerName',
      displayName: 'Photographer Name',
      description: 'Name of the photographer',
      type: 'string',
      category: 'photographer',
      required: true,
      defaultValue: 'Temps D\'arrêt Photography',
      examples: [
        { value: 'John Photographer', description: 'Individual photographer' },
        { value: 'Temps D\'arrêt Photography', description: 'Business name' },
      ],
    },
    {
      name: 'photographerEmail',
      displayName: 'Photographer Email',
      description: 'Contact email for the photographer',
      type: 'email',
      category: 'photographer',
      required: false,
      defaultValue: 'contact@tempsdarret.studio',
    },
    {
      name: 'magicLinkUrl',
      displayName: 'Magic Link URL',
      description: 'Secure URL for accessing the photo gallery',
      type: 'url',
      category: 'system',
      required: true,
    },
    {
      name: 'expirationDate',
      displayName: 'Link Expiration Date',
      description: 'Date when the magic link expires',
      type: 'date',
      category: 'system',
      required: true,
    },
    {
      name: 'eventDate',
      displayName: 'Event Date',
      description: 'Date when the photography event took place',
      type: 'date',
      category: 'shoot',
      required: false,
    },
    {
      name: 'eventLocation',
      displayName: 'Event Location',
      description: 'Location where the photography event took place',
      type: 'string',
      category: 'shoot',
      required: false,
      examples: [
        { value: 'Central Park, New York', description: 'Outdoor location' },
        { value: 'Grand Ballroom, Hotel Plaza', description: 'Indoor venue' },
      ],
    },
    {
      name: 'totalPhotoCount',
      displayName: 'Total Photo Count',
      description: 'Total number of photos in the gallery',
      type: 'number',
      category: 'system',
      required: false,
    },
    {
      name: 'archiveSize',
      displayName: 'ZIP Size',
      description: 'ZIP size in MB or GB',
      type: 'string',
      category: 'system',
      required: false,
    },
    {
      name: 'galleryUrl',
      displayName: 'Gallery URL',
      description: 'URL to the photo gallery',
      type: 'url',
      category: 'system',
      required: false,
    },
  ];

  for (const variableData of variables) {
    try {
      await payload.create({
        collection: 'template-variables',
        data: variableData,
      });
    } catch (error) {
      // Skip if variable already exists
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('duplicate')) {
        console.error(`Failed to create variable ${variableData.name}:`, error);
      }
    }
  }

  console.log(`✅ Template variables seeded`);
};

await seedTemplates();