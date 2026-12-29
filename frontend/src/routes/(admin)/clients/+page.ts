import { listShoots, orSignIn } from '$lib/api';
import { clientsOf } from '$lib/studio/clients';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => ({ clients: clientsOf(await orSignIn(listShoots(fetch))) });
