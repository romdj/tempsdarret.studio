import { getServiceConfig } from '@tempsdarret/shared/config';

// Docker Compose passes a setting that was left out as an empty text
const firstAddress = (list = ''): string | undefined =>
  list.split(',').map((address) => address.trim()).find((address) => address !== '');

// Derived from the canonical service registry (single source of truth);
// env vars still override at runtime. Resend settings feed the email sender.
export const appConfig = {
  ...getServiceConfig('notification-service'),
  /** Who receives the contact form: the first address the photographer signs in with, by default. */
  contactEmail: firstAddress(process.env['CONTACT_EMAIL']) ?? firstAddress(process.env['STUDIO_EMAILS']) ?? '',
  resend: {
    apiKey: process.env['RESEND_API_KEY'] ?? '',
    defaultFromEmail: process.env['DEFAULT_FROM_EMAIL'] ?? 'noreply@tempsdarret.studio',
    defaultFromName: process.env['DEFAULT_FROM_NAME'] ?? "Temps D'arrêt Photography"
  }
};
