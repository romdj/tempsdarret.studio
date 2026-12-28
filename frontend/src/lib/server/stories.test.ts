import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROJECTS } from '$lib/content/projects';
import { getStory, listStories } from './stories';

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/paraglide/runtime', async (load) => ({ ...await load<object>(), getLocale: () => 'fr' }));

const photo = { id: 'p1', width: 6000, height: 4000 };
const published = {
	category: 'weddings', slug: 'emma-louis', photoCount: 2, cover: photo,
	fr: { title: 'Emma et Louis', description: 'À Lutry' }, en: { title: 'Emma and Louis' }
};
const answering = (answer: () => Response): typeof fetch => vi.fn(async () => answer());
const down = answering(() => { throw new Error('down'); });
const quiet = (): unknown => vi.spyOn(console, 'error').mockImplementation(() => undefined);

afterEach(() => vi.restoreAllMocks());

describe('listStories', () => {
	it('puts the published stories first, with photos anyone may see', async () => {
		const [first, ...others] = await listStories(answering(() => Response.json({ data: [published] })));
		expect(first).toMatchObject({ title: 'Emma et Louis', cover: { src: '/api/v1/files/p1/public?resolution=high', alt: 'Emma et Louis' } });
		expect(others).toHaveLength(PROJECTS.length);
	});

	it('shows a project once when it is published from the studio too', async () => {
		const { category, slug } = PROJECTS[0] as typeof PROJECTS[number];
		const stories = await listStories(answering(() => Response.json({ data: [{ ...published, category, slug }] })));
		expect(stories).toHaveLength(PROJECTS.length);
		expect(stories[0]?.title).toBe('Emma et Louis');
	});

	it('still shows the projects of the website when the backend is down', async () => {
		quiet();
		expect(await listStories(down)).toHaveLength(PROJECTS.length);
	});
});

describe('getStory', () => {
	const missing = answering(() => Response.json({}, { status: 404 }));

	it('gives a published story', async () => {
		const send = answering(() => Response.json({ data: { ...published, photos: [photo, { ...photo, id: 'p2', caption: 'Le bal' }] } }));
		expect(await getStory(send, 'weddings', 'emma-louis')).toMatchObject({ description: 'À Lutry', photos: [{ alt: 'Emma et Louis' }, { alt: 'Le bal' }] });
	});

	it('gives a project of the website', async () => {
		expect((await getStory(missing, 'business', 'bar-kaya'))?.photos).toHaveLength(8);
	});

	it('knows a wrong address from a backend that is down', async () => {
		quiet();
		expect(await getStory(missing, 'weddings', 'nobody')).toBeUndefined();
		await expect(getStory(down, 'weddings', 'nobody')).rejects.toMatchObject({ status: 503 });
	});
});
