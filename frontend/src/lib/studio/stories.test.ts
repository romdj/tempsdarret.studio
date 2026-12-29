import { afterEach, expect, it, vi } from 'vitest';
import { createStory } from './stories';

afterEach(() => { vi.unstubAllGlobals(); });

const texts = { title: 'Au parc', description: '', en: { title: '', description: '' } };

/** A backend with these categories. Returns what was sent to it. */
const backend = (categories: { id: string; urlSlug: string }[]): { path: string; body: unknown }[] => {
	const sent: { path: string; body: unknown }[] = [];
	vi.stubGlobal('fetch', vi.fn(async (path: string, { method, body }: RequestInit) => {
		if (method === 'POST') {
			sent.push({ path, body: JSON.parse(String(body)) });
			return Response.json({ data: { id: path.endsWith('/portfolios') ? 'new-category' : 'story' } });
		}
		return Response.json({ data: categories, meta: { totalPages: 1 } });
	}));
	return sent;
};

it('puts a story in the category that exists', async () => {
	const sent = backend([{ id: 'portraits-id', urlSlug: 'portraits' }]);
	expect(await createStory(texts, 'portraits', 'shoot', 'romain')).toBe('story');
	expect(sent).toEqual([{
		path: '/api/v1/galleries',
		body: { title: 'Au parc', description: '', en: {}, type: 'portfolio_showcase', shootId: 'shoot', portfolioId: 'portraits-id' }
	}]);
});

it('creates the category with its first story', async () => {
	const sent = backend([]);
	await createStory(texts, 'portraits', 'shoot', 'romain');
	expect(sent).toMatchObject([
		{ path: '/api/v1/portfolios', body: { urlSlug: 'portraits', visibility: 'public' } },
		{ path: '/api/v1/galleries', body: { portfolioId: 'new-category' } }
	]);
});
