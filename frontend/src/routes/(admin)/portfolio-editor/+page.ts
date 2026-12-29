import { listShoots, orSignIn } from '$lib/api';
import { listEditedStories } from '$lib/studio/stories';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
	const [stories, shoots] = await orSignIn(Promise.all([listEditedStories(fetch), listShoots(fetch)]));
	return { stories, shoots };
};
