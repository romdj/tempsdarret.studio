import { error } from '@sveltejs/kit';
import { m } from '$lib/paraglide/messages';
import { getLocale } from '$lib/paraglide/runtime';
import { CATEGORIES, PROJECTS, isCategory } from '$lib/content/projects';
import { picture, srcsetOf, type Picture } from '$lib/pictures';
import { gatewayUrl } from './gateway';

/** A project of the portfolio, in the visitor's language. */
export interface StorySummary {
	category: string;
	slug: string;
	title: string;
	photoCount: number;
	cover: Picture;
}

export interface Story extends StorySummary {
	description?: string | undefined;
	photos: Picture[];
}

interface PublishedPhoto { id: string; width: number; height: number; caption?: string }
interface Texts { title: string; description?: string }
interface Published {
	category: string;
	slug: string;
	fr: Texts;
	en: Texts;
	cover: PublishedPhoto;
	photoCount: number;
}

/** A visitor should not wait for the backend: the projects kept with the website show without it. */
const PATIENCE_MS = 3000;

/** Null when there is no such story, undefined when the backend gave no answer. */
const ask = async <T>(send: typeof fetch, path: string): Promise<T | null | undefined> => {
	try {
		const response = await send(gatewayUrl(path), { signal: AbortSignal.timeout(PATIENCE_MS) });
		if (response.status === 404) {
			return null;
		}
		if (!response.ok) {
			throw new Error(`The API answered ${response.status}`);
		}
		return ((await response.json()) as { data: T }).data;
	} catch (problem) {
		// eslint-disable-next-line no-console
		console.error(`Could not read ${path}:`, problem);
		return undefined;
	}
};

const publicPicture = (photo: PublishedPhoto, title: string): Picture => {
	const url = (size: string): string => `/api/v1/files/${encodeURIComponent(photo.id)}/public?resolution=${size}`;
	const { width, height, caption } = photo;
	return { src: url('high'), srcset: srcsetOf(photo, url), width, height, alt: caption ?? title };
};

const summary = (story: Published): StorySummary => {
	const { category, slug, photoCount, cover } = story;
	const { title } = story[getLocale()];
	return { category, slug, title, photoCount, cover: publicPicture(cover, title) };
};

const kept = (): Story[] => PROJECTS.map(({ category, slug, title, description, photos: names, cover }) => {
	const photos = names.map(picture);
	return {
		category, slug, title: title(), description: description?.(),
		photoCount: photos.length, cover: cover ? picture(cover) : photos[0] as Picture, photos
	};
});

const address = ({ category, slug }: { category: string; slug: string }): string => `${category}/${slug}`;

export const listStories = async (send: typeof fetch): Promise<StorySummary[]> => {
	const published = (await ask<Published[]>(send, '/stories') ?? []).map(summary);
	const taken = new Set(published.map(address));
	return [
		...published,
		...kept()
			.filter((story) => !taken.has(address(story)))
			.map(({ photos: _photos, description: _description, ...story }) => story)
	];
};

export const getStory = async (send: typeof fetch, category: string, slug: string): Promise<Story | undefined> => {
	const published = await ask<Published & { photos: PublishedPhoto[] }>(
		send, `/stories/${encodeURIComponent(category)}/${encodeURIComponent(slug)}`
	);
	if (published) {
		const story = summary(published);
		return {
			...story,
			description: published[getLocale()].description,
			photos: published.photos.map((photo) => publicPicture(photo, story.title))
		};
	}
	const story = kept().find((project) => address(project) === `${category}/${slug}`);
	// It may well exist, so search engines should come back
	return story ?? (published === undefined ? error(503) : undefined);
};

export const categoryName = (category: string): string => isCategory(category) ? CATEGORIES[category]() : m.portfolio();
