import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params, parent }) => {
	const { gallery } = await parent();
	const index = gallery?.photos.findIndex(({ id }) => id === params.photo) ?? -1;
	if (gallery && index === -1) {
		error(404);
	}
	return { index };
};
