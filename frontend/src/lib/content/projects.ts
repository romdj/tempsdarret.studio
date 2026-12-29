import { m } from '$lib/paraglide/messages';
import type { PhotoName } from '$lib/pictures';

/** The categories of the portfolio, in the order of the page. The names are also in the addresses. */
export const CATEGORIES = {
	weddings: m.category_weddings,
	events: m.category_events,
	portraits: m.category_portraits,
	families: m.category_families,
	business: m.category_business
} as const;

export type Category = keyof typeof CATEGORIES;

export const isCategory = (name: string): name is Category => Object.hasOwn(CATEGORIES, name);

interface Project {
	category: Category;
	slug: string;
	title: () => string;
	description?: () => string;
	/** The first one is the cover, unless `cover` says otherwise. */
	photos: PhotoName[];
	cover?: PhotoName;
}

/** The projects kept with the website. Stories published from the studio come before them. */
export const PROJECTS: Project[] = [
	{
		category: 'business', slug: 'bar-kaya', title: m.project_kaya, description: m.project_kaya_text,
		photos: ['kaya-103', 'kaya-105', 'kaya-119', 'kaya-121', 'kaya-112', 'kaya-114', 'kaya-125', 'kaya-123']
	},
	{ category: 'families', slug: 'couronne-de-fleurs', title: m.project_flowers, photos: ['fleurs'] },
	{ category: 'business', slug: 'chalet-sous-la-neige', title: m.project_chalet, photos: ['chalet'] },
	{ category: 'portraits', slug: 'jeu-de-boules', title: m.project_boules, photos: ['boules'] },
	{ category: 'portraits', slug: 'pres-de-la-fenetre', title: m.project_window, photos: ['fenetre'] },
	{ category: 'portraits', slug: 'au-parc', title: m.project_park, photos: ['parc'] },
	{ category: 'families', slug: 'a-trois', title: m.project_family, photos: ['a-trois'], cover: 'a-trois-portrait' },
	{ category: 'portraits', slug: 'sur-fond-gris', title: m.project_grey, photos: ['fond-gris'] },
	{ category: 'business', slug: 'en-cuisine', title: m.project_kitchen, photos: ['cuisine'] },
	{ category: 'business', slug: 'salle-d-attente', title: m.project_waiting_room, photos: ['salle-attente'] }
];
