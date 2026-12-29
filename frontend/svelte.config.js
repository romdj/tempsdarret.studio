import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	// Consult https://svelte.dev/docs/kit/integrations
	// for more information about preprocessors
	preprocess: vitePreprocess(),

	kit: {
		// Sign-in and stories need a server, so the website runs on Node
		adapter: adapter(),
		// The server sees /fr/about as /about, so relative asset links would miss a level
		paths: { relative: false }
	}
};

export default config;
