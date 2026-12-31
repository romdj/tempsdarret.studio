import { error, isRedirect } from '@sveltejs/kit';
import { page } from '$app/state';
import { ApiError, getGallery, getShoot, orSignIn, type Gallery, type Shoot } from '$lib/api';
import { listEmails, listFiles, listPeople, type Email, type Invitation, type StoredFile } from '$lib/studio/api';
import type { PageLoad } from './$types';

interface ShootPage {
	shoot: Shoot;
	gallery: Gallery;
	files: StoredFile[];
	people: Invitation[];
	emails: Email[];
}

export const load: PageLoad = async ({ params: { id }, route, fetch }) => {
	try {
		const [shoot, gallery, files, people, emails] = await orSignIn(Promise.all([
			getShoot(id, fetch), getGallery(id, fetch), listFiles(id, fetch), listPeople(id, fetch),
			listEmails({ shootId: id }, fetch)
		]));
		return { shoot, gallery, files, people, emails, isOutdated: false };
	} catch (reason) {
		if (reason instanceof ApiError && reason.status === 404) {
			error(404);
		}
		// The page refreshes itself: an error page would lose the photos being sent
		if (!isRedirect(reason) && page.route.id === route.id && page.params['id'] === id && page.data['shoot']) {
			return { ...(page.data as ShootPage), isOutdated: true };
		}
		throw reason;
	}
};
