import type { Shoot } from '$lib/api';

export interface Client {
	email: string;
	shoots: Shoot[];
}

/** The clients behind a list of shoots, in alphabetical order. */
export const clientsOf = (shoots: Shoot[]): Client[] => {
	const clients = new Map<string, Shoot[]>();
	for (const shoot of shoots) {
		if (shoot.clientEmail) {
			const email = shoot.clientEmail.toLowerCase();
			clients.set(email, [...(clients.get(email) ?? []), shoot]);
		}
	}
	return [...clients]
		.map(([email, theirs]) => ({ email, shoots: theirs }))
		.sort((a, b) => a.email.localeCompare(b.email));
};

/** Those whose address, or a shoot of theirs, contains the words. */
export const findClients = (clients: Client[], words: string): Client[] => {
	const wanted = words.trim().toLowerCase();
	return clients.filter(({ email, shoots }) =>
		email.includes(wanted) || shoots.some(({ title }) => title.toLowerCase().includes(wanted)));
};
