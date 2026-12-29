import { error } from '@sveltejs/kit';
import { ApiError, getGallery, orSignIn } from '$lib/api';
import { getEditedStory } from '$lib/studio/stories';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params, fetch }) => {
	try {
		const edited = await orSignIn(getEditedStory(params.id, fetch));
		const { shootId } = edited.story;
		return { ...edited, images: shootId ? (await orSignIn(getGallery(shootId, fetch))).photos : [] };
	} catch (reason) {
		if (reason instanceof ApiError && reason.status === 404) {
			error(404);
		}
		throw reason;
	}
};
