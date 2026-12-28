import { listStories } from '$lib/server/stories';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch }) => ({
	latest: (await listStories(fetch)).slice(0, 3)
});
