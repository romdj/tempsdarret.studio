import { redirect } from '@sveltejs/kit';
import { isOpen, listShared, listShoots, orSignIn } from '$lib/api';
import { localizeHref } from '$lib/paraglide/runtime';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, parent }) => {
	const { session } = await parent();
	if (session?.role === 'photographer') {
		redirect(303, localizeHref('/shoots'));
	}
	const [own, shared] = await orSignIn(Promise.all([listShoots(fetch), listShared(fetch)]));
	const shoots = [...own, ...shared];
	const [only] = shoots;
	if (shoots.length === 1 && only && isOpen(only)) {
		redirect(303, localizeHref(`/galleries/${only.id}`));
	}
	return { shoots };
};
