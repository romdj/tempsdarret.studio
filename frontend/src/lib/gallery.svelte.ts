import type { Gallery } from '$lib/api';

/**
 * One gallery, shared by its page and its photo pages, so a favourite chosen on
 * one shows on the other without loading everything again.
 */
export const reactiveGallery = (gallery: Gallery): Gallery => {
	const shared = $state(gallery);
	return shared;
};
