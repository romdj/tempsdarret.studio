import { isOpen, listShoots, orSignIn } from '$lib/api';
import { listEmails } from '$lib/studio/api';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
	const [shoots, failedEmails] = await orSignIn(Promise.all([
		listShoots(fetch), listEmails({ status: 'failed' }, fetch)
	]));
	return { waiting: shoots.filter((shoot) => !isOpen(shoot)), failedEmails };
};
