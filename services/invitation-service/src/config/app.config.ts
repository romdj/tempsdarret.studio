import { getServiceConfig } from '@tempsdarret/shared/config';

// Derived from the canonical service registry (single source of truth);
// env vars still override at runtime. Durations carry their unit ("7d").
export const appConfig = {
  ...getServiceConfig('invitation-service'),
  // How long an emailed link waits for its first click (ADR-003)
  invitationTtl: process.env['INVITATION_TTL'] ?? '7d',
  // How long someone stays signed in after that click (ADR-003)
  sessionTtl: process.env['SESSION_TTL'] ?? '90d',
  // Addresses that sign in as the photographer
  studioEmails: (process.env['STUDIO_EMAILS'] ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
};
