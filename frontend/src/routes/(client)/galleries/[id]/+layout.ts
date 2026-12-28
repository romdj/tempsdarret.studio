import { error } from '@sveltejs/kit';
import { ApiError, archiveTypes, getGallery, getShoot, orSignIn } from '$lib/api';
import { reactiveGallery } from '$lib/gallery.svelte';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ params, fetch }) => {
	try {
		const gallery = await orSignIn(getGallery(params.id, fetch));
		return {
			gallery: reactiveGallery(gallery),
			// Guests look at the photos, they do not get the files
			archiveTypes: gallery.viewer === 'guest' ? [] : await orSignIn(archiveTypes(params.id, fetch))
		};
	} catch (reason) {
		if (!(reason instanceof ApiError) || reason.status !== 404) {
			throw reason;
		}
	}
	// Not open yet: its client may still know that it is on its way
	try {
		return { waitingFor: await orSignIn(getShoot(params.id, fetch)) };
	} catch (reason) {
		if (reason instanceof ApiError && reason.status === 404) {
			error(404);
		}
		throw reason;
	}
};
