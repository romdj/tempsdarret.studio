import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '$lib/paraglide/runtime';
import { gatewayUrl } from '$lib/server/gateway';
import { SESSION_COOKIE } from '$lib/server/session';
import type { Actions } from './$types';

const REFUSALS = ['EXPIRED', 'USED', 'REPLACED', 'INVALID'] as const;
type Refusal = typeof REFUSALS[number] | 'UNAVAILABLE';

interface SignIn {
	accessToken: string;
	expiresIn: number;
	role: 'client' | 'photographer';
	shootId?: string;
}

const home = (role: SignIn['role']): string => role === 'photographer' ? '/dashboard' : '/galleries';

export const actions: Actions = {
	// A link works once, and mail programs open links to check them. So opening
	// the page uses nothing up: only the button does.
	default: async ({ params, cookies, fetch, locals, request }) => {
		let refusal: Refusal = 'UNAVAILABLE';
		let signIn: SignIn | undefined;
		try {
			const response = await fetch(gatewayUrl(`/magic-links/${encodeURIComponent(params.token)}`), {
				// Names the device in the list of signed-in devices
				headers: { 'user-agent': request.headers.get('user-agent') ?? '' }
			});
			const body = await response.json() as { data?: SignIn; code?: string };
			signIn = response.ok ? body.data : undefined;
			refusal = REFUSALS.find((code) => code === body.code) ?? 'UNAVAILABLE';
		} catch (error) {
			// eslint-disable-next-line no-console
			console.error('Could not check a sign-in link:', error);
		}

		if (!signIn) {
			// Someone reopening the email they signed in with
			if (refusal === 'USED' && locals.session) {
				redirect(303, localizeHref(home(locals.session.role)));
			}
			return fail(refusal === 'UNAVAILABLE' ? 503 : 401, { refusal });
		}
		cookies.set(SESSION_COOKIE, signIn.accessToken, { path: '/', maxAge: signIn.expiresIn });
		redirect(303, localizeHref(signIn.shootId ? `/galleries/${signIn.shootId}` : home(signIn.role)));
	}
};
