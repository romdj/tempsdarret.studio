import { listShoots, orSignIn } from '$lib/api';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => ({ shoots: await orSignIn(listShoots(fetch)) });
