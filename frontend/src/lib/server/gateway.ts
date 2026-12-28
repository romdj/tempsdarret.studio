import { env } from '$env/dynamic/private';

/** Where this server reaches the API. Browsers use /api on the website's own address. */
export const gatewayUrl = (path: string): string =>
	`${env['API_BASE_URL'] ?? 'http://localhost:8000'}/api/v1${path}`;
