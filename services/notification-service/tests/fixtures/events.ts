/**
 * Event Fixtures
 * Realistic event payloads for testing event-driven notification flows
 */

import { InvitationCreatedEvent } from '../../src/shared/contracts/notifications.events.js';

export const invitationCreatedEvent: InvitationCreatedEvent = {
  eventType: 'invitation.created',
  invitationId: 'inv_abc123',
  shootId: 'shoot_123',
  clientEmail: 'client@example.com',
  clientName: 'John Smith',
  shootDetails: {
    eventName: 'Sarah & Michael Wedding',
    eventDate: '2024-09-15',
    eventLocation: 'Château de Versailles',
    photographerName: 'Emma Photography',
    photographerEmail: 'emma@photography.com',
  },
  magicLinkUrl: 'https://gallery.example.com/access/abc123xyz',
  expirationDate: '2024-09-22',
  timestamp: new Date().toISOString(),
};

// Batch events for testing high-volume scenarios
export function generateBatchEvents(count: number): InvitationCreatedEvent[] {
  return Array.from({ length: count }, (_, i) => ({
    ...invitationCreatedEvent,
    invitationId: `inv_batch_${i}`,
    shootId: `shoot_batch_${i}`,
    clientEmail: `client${i}@example.com`,
    clientName: `Test Client ${i}`,
    timestamp: new Date(Date.now() + i * 1000).toISOString() // Stagger timestamps
  }));
}
