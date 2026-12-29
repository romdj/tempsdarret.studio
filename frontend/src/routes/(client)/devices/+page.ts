import { listDevices, orSignIn } from '$lib/api';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => ({ devices: await orSignIn(listDevices(undefined, fetch)) });
