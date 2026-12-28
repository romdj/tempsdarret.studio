import { error } from '@sveltejs/kit';
import { categoryName, getStory, listStories } from '$lib/server/stories';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params: { category, slug } }) => {
	const [story, all] = await Promise.all([getStory(fetch, category, slug), listStories(fetch)]);
	if (!story) {
		error(404);
	}
	const others = all.filter((other) => other.category !== category || other.slug !== slug);
	// Projects of the same category first
	others.sort((a, b) => Number(b.category === category) - Number(a.category === category));
	return { story, category: categoryName(category), others: others.slice(0, 3) };
};
