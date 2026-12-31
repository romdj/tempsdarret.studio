import { m } from '$lib/paraglide/messages';
import type { PhotoName } from '$lib/pictures';

export interface Service {
	slug: string;
	audience: 'you' | 'business';
	title: () => string;
	text: () => string;
	/** For the page of the service, when the text of the list is too short there. */
	intro?: () => string;
	/** Shows the price in the list too. */
	hasPriceInList?: boolean;
	/** Romain comes to photograph, so the page tells how a shoot goes. */
	isShoot: boolean;
	/** One in colour, then one in black and white. */
	photos: [PhotoName, PhotoName];
}

export const SERVICES: Service[] = [
	{
		slug: 'portraits', audience: 'you', isShoot: true,
		title: m.service_portraits, text: m.service_portraits_text, intro: m.service_portraits_intro, photos: ['parc', 'a-trois-portrait']
	},
	{
		slug: 'parties', audience: 'you', isShoot: true,
		title: m.service_parties, text: m.service_parties_text, photos: ['parc', 'kaya-105']
	},
	{
		slug: 'aftermovies', audience: 'you', isShoot: false,
		title: m.service_aftermovies, text: m.service_aftermovies_text, photos: ['kaya-119', 'boules']
	},
	{
		slug: 'commercial', audience: 'business', isShoot: true,
		title: m.service_commercial, text: m.service_commercial_text, photos: ['cuisine', 'chalet']
	},
	{
		slug: 'events', audience: 'business', isShoot: true, hasPriceInList: true,
		title: m.service_events, text: m.service_events_text, photos: ['kaya-112', 'kaya-125']
	},
	{
		slug: 'team-building', audience: 'business', isShoot: true,
		title: m.service_team_building, text: m.service_team_building_text, photos: ['cuisine', 'parc']
	},
	{
		slug: 'fashion', audience: 'business', isShoot: true,
		title: m.service_fashion, text: m.service_fashion_text, photos: ['fenetre', 'boules']
	},
	{
		slug: 'workshops', audience: 'business', isShoot: false,
		title: m.service_workshops, text: m.service_workshops_text, photos: ['fond-gris', 'fenetre']
	},
	{
		slug: 'retouching', audience: 'business', isShoot: false,
		title: m.service_retouching, text: m.service_retouching_text, photos: ['fleurs', 'fenetre']
	},
	{
		slug: 'video-editing', audience: 'business', isShoot: false,
		title: m.service_video_editing, text: m.service_video_editing_text, photos: ['kaya-121', 'kaya-105']
	}
];
