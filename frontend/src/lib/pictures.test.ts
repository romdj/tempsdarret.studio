import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { picture, srcsetOf } from './pictures';
import { PROJECTS } from './content/projects';

describe('srcsetOf', () => {
	const url = (size: string): string => `/${size}`;

	it('gives the real width of each size, which is smaller for a portrait', () => {
		expect(srcsetOf({ width: 4000, height: 6000 }, url)).toBe('/thumb 267w, /medium 800w, /high 1600w');
	});

	it('never promises more than the photo has', () => {
		expect(srcsetOf({ width: 900, height: 600 }, url)).toBe('/thumb 400w, /medium 900w, /high 900w');
	});
});

it('has the files of every photo of the portfolio', () => {
	for (const name of PROJECTS.flatMap(({ photos }) => photos)) {
		for (const file of picture(name).srcset.split(', ')) {
			expect(existsSync(`static${file.split(' ')[0]}`), file).toBe(true);
		}
	}
});
