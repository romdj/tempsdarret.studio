const BROWSERS: [RegExp, string][] = [
	[/Edg(e|A|iOS)?\//, 'Edge'],
	[/SamsungBrowser\//, 'Samsung Internet'],
	[/Firefox\/|FxiOS\//, 'Firefox'],
	[/Chrome\/|CriOS\//, 'Chrome'],
	[/Safari\//, 'Safari']
];
const SYSTEMS: [RegExp, string][] = [
	[/iPhone/, 'iPhone'],
	[/iPad/, 'iPad'],
	[/Android/, 'Android'],
	[/Mac OS X/, 'Mac'],
	[/Windows/, 'Windows'],
	[/Linux/, 'Linux']
];

/** Turns a user agent into "Safari, iPhone". Empty when nothing is recognised. */
export const describeDevice = (userAgent: string): string =>
	[BROWSERS, SYSTEMS]
		.map((names) => names.find(([pattern]) => pattern.test(userAgent))?.[1])
		.filter(Boolean)
		.join(', ');
