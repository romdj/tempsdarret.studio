export interface Town {
	name: string;
	canton: string;
}

/** Towns suggested on the contact page. English name after the slash when it differs. */
const TOWNS = [
	'Lausanne VD', 'Genève/Geneva GE', 'Zurich ZH', 'Berne/Bern BE', 'Bâle/Basel BS', 'Lucerne LU', 'Fribourg FR',
	'Neuchâtel NE', 'Sion VS', 'Lugano TI', 'Montreux VD', 'Vevey VD', 'Morges VD', 'Nyon VD', 'Yverdon-les-Bains VD',
	'Pully VD', 'Lutry VD', 'Renens VD', 'Cully VD', 'Aigle VD', 'Villars-sur-Ollon VD', 'Gruyères FR', 'Bulle FR',
	'Morat/Murten FR', 'Martigny VS', 'Sierre VS', 'Verbier VS', 'Crans-Montana VS', 'Zermatt VS', 'Gstaad BE',
	'Interlaken BE', 'Thoune/Thun BE', 'Bienne/Biel BE', 'La Chaux-de-Fonds NE', 'Delémont JU', 'Soleure/Solothurn SO',
	'Aarau AG', 'Winterthour/Winterthur ZH', 'Saint-Gall/St. Gallen SG', 'Schaffhouse/Schaffhausen SH', 'Zoug/Zug ZG',
	'Coire/Chur GR', 'Davos GR', 'Saint-Moritz/St. Moritz GR', 'Bellinzone/Bellinzona TI', 'Locarno TI', 'Carouge GE',
	'Versoix GE'
].map((entry) => {
	const [fr = '', en = fr] = entry.slice(0, -3).split('/');
	return { fr, en, canton: entry.slice(-2) };
});

const plain = (text: string): string =>
	text.normalize('NFD').replaceAll('-', ' ').replace(/[^a-zA-Z ]/g, '').toLowerCase().trim();

export const findTowns = (typed: string, locale: 'fr' | 'en'): Town[] => {
	const start = plain(typed);
	if (!start) {
		return [];
	}
	return TOWNS
		.filter(({ fr, en }) => [fr, en].some((name) => ` ${plain(name)}`.includes(` ${start}`)))
		.slice(0, 5)
		.map((town) => ({ name: town[locale], canton: town.canton }));
};
