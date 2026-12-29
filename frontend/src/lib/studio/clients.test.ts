import { describe, expect, it } from 'vitest';
import type { Shoot } from '$lib/api';
import { clientsOf, findClients } from './clients';

const shoot = (id: string, title: string, clientEmail?: string): Shoot =>
	({ id, title, status: 'planned', ...(clientEmail && { clientEmail }) });

const clients = clientsOf([
	shoot('1', 'Portraits', 'zoe@example.com'),
	shoot('2', 'Fiançailles', 'Emma@example.com'),
	shoot('3', 'Mariage', 'emma@example.com'),
	shoot('4', 'Essai')
]);

describe('clients', () => {
	it('groups the shoots of one address, however it was typed', () => {
		expect(clients.map(({ email, shoots }) => [email, shoots.map(({ id }) => id)])).toEqual([
			['emma@example.com', ['2', '3']],
			['zoe@example.com', ['1']]
		]);
	});

	it('finds a client by address or by shoot', () => {
		expect(findClients(clients, ' ZOE ').map(({ email }) => email)).toEqual(['zoe@example.com']);
		expect(findClients(clients, 'mariage').map(({ email }) => email)).toEqual(['emma@example.com']);
		expect(findClients(clients, '')).toHaveLength(2);
	});
});
