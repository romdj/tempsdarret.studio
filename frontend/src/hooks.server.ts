import type { Handle, HandleFetch } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import { paraglideMiddleware } from '$lib/paraglide/server';
import { gatewayUrl } from '$lib/server/gateway';
import { SESSION_COOKIE, readSession } from '$lib/server/session';

/** Sends an address without a language to /fr or /en, and sets <html lang>. */
const language: Handle = async ({ event, resolve }) =>
	paraglideMiddleware(event.request, async ({ request, locale }) => {
		event.request = request;
		return resolve(event, {
			transformPageChunk: ({ html }) => html.replace('%lang%', locale)
		});
	}, { redirect: 'navigation' });

const session: Handle = async ({ event, resolve }) => {
	event.locals.session = readSession(event.cookies.get(SESSION_COOKIE));
	return resolve(event);
};

export const handle = sequence(language, session);

/** Tells the API who is visiting. Without it, its limits count all visitors as this server. */
export const handleFetch: HandleFetch = async ({ event, request, fetch }) => {
	if (request.url.startsWith(gatewayUrl(''))) {
		request.headers.set('x-forwarded-for', event.getClientAddress());
	}
	return fetch(request);
};
