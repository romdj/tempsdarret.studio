import { redirect } from '@sveltejs/kit';
import { localizeHref } from '$lib/paraglide/runtime';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	if (locals.session?.role !== 'photographer') {
		redirect(303, localizeHref(locals.session ? '/galleries' : '/login'));
	}
};
