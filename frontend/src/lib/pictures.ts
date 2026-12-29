import { m } from '$lib/paraglide/messages';

export interface Picture {
	src: string;
	srcset: string;
	width: number;
	height: number;
	alt: string;
}

/** The photos kept with the website, in static/photos: width and height of the large file, and the description. */
const PHOTOS = {
	'parc': [1800, 2700, m.alt_park],
	'boules': [1800, 2700, m.alt_boules],
	'fenetre': [1800, 2700, m.alt_window],
	'fond-gris': [1800, 2700, m.alt_grey],
	'a-trois': [1800, 1200, m.alt_family],
	// The same photo with its background carried on above, for upright frames
	'a-trois-portrait': [1500, 1918, m.alt_family],
	'fleurs': [1800, 2061, m.alt_flowers],
	'cuisine': [1800, 1200, m.alt_kitchen],
	'salle-attente': [1800, 1200, m.alt_waiting_room],
	'chalet': [1800, 1200, m.alt_chalet],
	'kaya-103': [1800, 1200, m.alt_kaya_strain],
	'kaya-105': [1800, 2700, m.alt_kaya_lean],
	'kaya-112': [1800, 1987, m.alt_kaya_close],
	'kaya-114': [1800, 1441, m.alt_kaya_counter],
	'kaya-119': [1800, 2700, m.alt_kaya_stir],
	'kaya-121': [1800, 2700, m.alt_kaya_cut],
	'kaya-123': [1800, 2700, m.alt_kaya_rim],
	'kaya-125': [1800, 2700, m.alt_kaya_zest],
	'romain': [1500, 1829, m.alt_romain]
} as const satisfies Record<string, readonly [number, number, () => string]>;

export type PhotoName = keyof typeof PHOTOS;

export const picture = (name: PhotoName): Picture => {
	const [width, height, alt] = PHOTOS[name];
	return {
		src: `/photos/${name}-large.webp`,
		srcset: `/photos/${name}-small.webp 800w, /photos/${name}-large.webp ${width}w`,
		width,
		height,
		alt: alt()
	};
};

/** The longest side of each web size that file-service makes. */
const WEB_SIZES = { thumb: 400, medium: 1200, high: 2400 } as const;
export type WebSize = keyof typeof WEB_SIZES;

/** What a browser needs to choose between the web sizes of a photo from the backend. */
export const srcsetOf = (
	{ width, height }: { width: number; height: number }, url: (size: WebSize) => string
): string => {
	const widthOf = (size: WebSize): number =>
		Math.round(width * Math.min(1, WEB_SIZES[size] / Math.max(width, height)));
	return (Object.keys(WEB_SIZES) as WebSize[]).map((size) => `${url(size)} ${widthOf(size)}w`).join(', ');
};
