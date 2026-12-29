import { redirect } from '@sveltejs/kit';
import { listGuests, orSignIn } from '$lib/api';
import { localizeHref } from '$lib/paraglide/runtime';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params: { id }, fetch, parent }) => {
	const { gallery } = await parent();
	// A guest cannot invite, and a gallery that is not open has nothing to share yet
	if (!gallery || gallery.viewer === 'guest') {
		redirect(303, localizeHref(`/galleries/${id}`));
	}
	return { guests: await orSignIn(listGuests(id, fetch)) };
};
