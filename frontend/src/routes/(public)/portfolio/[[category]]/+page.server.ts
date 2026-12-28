import { error } from '@sveltejs/kit';
import { CATEGORIES } from '$lib/content/projects';
import { categoryName, listStories } from '$lib/server/stories';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params }) => {
	const all = await listStories(fetch);
	const stories = params.category ? all.filter(({ category }) => category === params.category) : all;
	if (stories.length === 0) {
		error(404);
	}
	return {
		stories,
		total: all.length,
		title: params.category ? categoryName(params.category) : undefined,
		// A category without a project is not offered
		categories: Object.keys(CATEGORIES)
			.map((slug) => ({ slug, name: categoryName(slug), count: all.filter(({ category }) => category === slug).length }))
			.filter(({ count }) => count > 0)
	};
};
