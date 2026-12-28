import { getLocale } from '$lib/paraglide/runtime';

// Plain English would give American dates
const region = (): string => getLocale() === 'en' ? 'en-GB' : 'fr-CH';

export const formatDate = (date: string): string =>
	new Date(date).toLocaleDateString(region(), { day: 'numeric', month: 'long', year: 'numeric' });

/** For the day of a shoot, which is the same day wherever it is read. */
export const formatDay = (date: string): string =>
	new Date(date).toLocaleDateString(region(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const formatTime = (date: string): string =>
	new Date(date).toLocaleString(region(), { dateStyle: 'medium', timeStyle: 'short' });

export const formatSize = (bytes: number): string => {
	const [value, unit] = bytes >= 1e9 ? [bytes / 1e9, 'gigabyte'] : [bytes / 1e6, 'megabyte'];
	return new Intl.NumberFormat(region(), {
		style: 'unit', unit, maximumFractionDigits: value < 10 ? 1 : 0
	}).format(value);
};
