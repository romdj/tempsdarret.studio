import { error } from '@sveltejs/kit';
import { SERVICES } from '$lib/content/services';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const service = SERVICES.find(({ slug }) => slug === params.slug);
	return service ? { service } : error(404);
};
