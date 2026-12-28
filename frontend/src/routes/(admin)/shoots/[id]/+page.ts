import { error } from '@sveltejs/kit';
import { ApiError, getGallery, getShoot, orSignIn } from '$lib/api';
import { listEmails, listFiles, listPeople } from '$lib/studio/api';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params: { id }, fetch }) => {
	try {
		const [shoot, gallery, files, people, emails] = await orSignIn(Promise.all([
			getShoot(id, fetch), getGallery(id, fetch), listFiles(id, fetch), listPeople(id, fetch),
			listEmails({ shootId: id }, fetch)
		]));
		return { shoot, gallery, files, people, emails };
	} catch (reason) {
		if (reason instanceof ApiError && reason.status === 404) {
			error(404);
		}
		throw reason;
	}
};
