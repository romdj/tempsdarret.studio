import { getLocale } from '$lib/paraglide/runtime';

export const formatDate = (date: string): string =>
	new Date(date).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' });

export const formatSize = (bytes: number): string => {
	const [value, unit] = bytes >= 1e9 ? [bytes / 1e9, 'gigabyte'] : [bytes / 1e6, 'megabyte'];
	return new Intl.NumberFormat(getLocale(), {
		style: 'unit', unit, maximumFractionDigits: value < 10 ? 1 : 0
	}).format(value);
};
