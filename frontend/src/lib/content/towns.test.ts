import { describe, expect, it } from 'vitest';
import { findTowns } from './towns';

const names = (typed: string, locale: 'fr' | 'en' = 'fr'): string[] => findTowns(typed, locale).map(({ name }) => name);

describe('findTowns', () => {
	it('suggests nothing before a letter is typed', () => {
		expect(names('')).toEqual([]);
		expect(names('  ')).toEqual([]);
	});

	it('gives the canton with the name', () => {
		expect(findTowns('lausa', 'fr')).toEqual([{ name: 'Lausanne', canton: 'VD' }]);
	});

	it('ignores accents, capitals and hyphens', () => {
		expect(names('GENEVE')).toEqual(['Genève']);
		expect(names('la chaux de')).toEqual(['La Chaux-de-Fonds']);
	});

	it('finds the start of any word, not the middle of one', () => {
		expect(names('bains')).toEqual(['Yverdon-les-Bains']);
		expect(names('ausanne')).toEqual([]);
	});

	it('shows the name in the language of the page, and finds it in both', () => {
		expect(names('geneva')).toEqual(['Genève']);
		expect(names('geneve', 'en')).toEqual(['Geneva']);
		expect(names('st. gall', 'en')).toEqual(['St. Gallen']);
	});

	it('suggests five towns at most', () => {
		expect(names('s')).toHaveLength(5);
	});
});
