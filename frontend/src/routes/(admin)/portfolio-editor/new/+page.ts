import { redirect } from '@sveltejs/kit';
import { getGallery, orSignIn } from '$lib/api';
import { localizeHref } from '$lib/paraglide/runtime';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ url, fetch }) => {
	const shootId = url.searchParams.get('shoot');
	if (!shootId) {
		redirect(303, localizeHref('/portfolio-editor'));
	}
	return { gallery: await orSignIn(getGallery(shootId, fetch)) };
};
