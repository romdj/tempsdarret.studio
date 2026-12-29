import { data, request } from '$lib/api';
import { CATEGORIES, isCategory, type Category } from '$lib/content/projects';

/**
 * The stories of the public site, as the photographer edits them. The backend
 * calls a category a portfolio, and a story a gallery of that portfolio.
 */

type Fetch = typeof fetch;

export interface EditedStory {
	id: string;
	shootId?: string;
	category?: Category;
	slug?: string;
	title: string;
	description?: string;
	en?: { title?: string; description?: string };
	isPublished: boolean;
}

export interface StoryPhoto { fileId: string; isCover: boolean }

export interface StoryTexts {
	title: string;
	description: string;
	en: { title: string; description: string };
}

interface Portfolio { id: string; urlSlug: string }
type StoredStory = Omit<EditedStory, 'category'> & { portfolioId: string; type: string };

const listAll = async <T>(path: string, send: Fetch): Promise<T[]> => {
	const found: T[] = [];
	for (let page = 1, pages = 1; page <= pages; page++) {
		const response = await request(`${path}?limit=100&page=${page}`, { fetch: send });
		const body = await response.json() as { data: T[]; meta: { totalPages: number } };
		found.push(...body.data);
		pages = body.meta.totalPages;
	}
	return found;
};

const listCategories = async (send: Fetch): Promise<Portfolio[]> => listAll('/portfolios', send);

const withCategory = ({ portfolioId, ...story }: StoredStory, categories: Portfolio[]): EditedStory => {
	const name = categories.find(({ id }) => id === portfolioId)?.urlSlug ?? '';
	return { ...story, ...(isCategory(name) && { category: name }) };
};

export const listEditedStories = async (send: Fetch): Promise<EditedStory[]> => {
	const [categories, galleries] = await Promise.all([listCategories(send), listAll<StoredStory>('/galleries', send)]);
	return galleries.filter(({ type }) => type !== 'client_gallery').map((story) => withCategory(story, categories));
};

export const getEditedStory = async (id: string, send: Fetch): Promise<{ story: EditedStory; photos: StoryPhoto[] }> => {
	const path = `/galleries/${encodeURIComponent(id)}`;
	const [categories, story, images] = await Promise.all([
		listCategories(send),
		data<StoredStory>(request(path, { fetch: send })),
		data<{ fileId: string; isFeatured: boolean }[]>(request(`${path}/images`, { fetch: send }))
	]);
	return {
		story: withCategory(story, categories),
		photos: images.map(({ fileId, isFeatured }) => ({ fileId, isCover: isFeatured }))
	};
};

/** The first story of a category creates the category. */
const categoryId = async (category: Category, photographerId: string): Promise<string> => {
	const known = (await listCategories(fetch)).find(({ urlSlug }) => urlSlug === category);
	return known?.id ?? (await data<Portfolio>(request('/portfolios', {
		method: 'POST',
		body: { photographerId, title: CATEGORIES[category]({}, { locale: 'fr' }), urlSlug: category, visibility: 'public' }
	}))).id;
};

const bodyOf = ({ title, description, en }: StoryTexts): object => ({
	title,
	description,
	en: { ...(en.title && { title: en.title }), ...(en.description && { description: en.description }) }
});

/** Creates a draft and returns its id. */
export const createStory = async (
	texts: StoryTexts, category: Category, shootId: string, photographerId: string
): Promise<string> => (await data<StoredStory>(request('/galleries', {
	method: 'POST',
	body: { ...bodyOf(texts), type: 'portfolio_showcase', shootId, portfolioId: await categoryId(category, photographerId) }
}))).id;

export const updateStory = async (
	id: string, texts: StoryTexts, category: Category, photographerId: string
): Promise<void> => {
	await request(`/galleries/${encodeURIComponent(id)}`, {
		method: 'PATCH', body: { ...bodyOf(texts), portfolioId: await categoryId(category, photographerId) }
	});
};

export const setStoryPhotos = async (id: string, photos: StoryPhoto[]): Promise<void> => {
	await request(`/galleries/${encodeURIComponent(id)}/photos`, { method: 'PUT', body: { photos } });
};

export const setPublished = async (id: string, isPublished: boolean): Promise<void> => {
	await request(`/galleries/${encodeURIComponent(id)}`, { method: 'PATCH', body: { isPublished } });
};

export const deleteStory = async (id: string): Promise<void> => {
	await request(`/galleries/${encodeURIComponent(id)}`, { method: 'DELETE' });
};
