import type { Reroute } from '@sveltejs/kit';
import { deLocalizeUrl } from '$lib/paraglide/runtime';

// /fr/galleries and /en/galleries are the same route
export const reroute: Reroute = ({ url }) => deLocalizeUrl(url).pathname;
