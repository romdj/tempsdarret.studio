import { redirect } from '@sveltejs/kit';
import { localizeHref } from '$lib/paraglide/runtime';
import { gatewayUrl } from '$lib/server/gateway';
import { SESSION_COOKIE } from '$lib/server/session';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies, locals, fetch }) => {
	const token = cookies.get(SESSION_COOKIE);
	if (locals.session && token) {
		try {
			// Ends the session itself, so a copy of the cookie stops working too
			await fetch(gatewayUrl(`/sessions/${encodeURIComponent(locals.session.id)}`), {
				method: 'DELETE',
				headers: { authorization: `Bearer ${token}` }
			});
		} catch (error) {
			// This device is signed out whatever happens
			// eslint-disable-next-line no-console
			console.error('Could not end the session:', error);
		}
	}
	cookies.delete(SESSION_COOKIE, { path: '/' });
	redirect(303, localizeHref('/'));
};
