import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			strategy: ['url', 'cookie', 'preferredLanguage', 'baseLocale'],
			// Both languages are in the address, so a bare address has none
			urlPatterns: [
				{
					pattern: '/:path(.*)?',
					localized: [
						['fr', '/fr/:path(.*)?'],
						['en', '/en/:path(.*)?']
					]
				}
			]
		}),
		sveltekit()
	],
	server: {
		proxy: {
			// Online, the web server in front of the website does this
			'/api': process.env['API_BASE_URL'] ?? 'http://localhost:8000'
		}
	},
	test: {
		include: ['src/**/*.test.ts']
	}
});
