import { describe, expect, it } from 'vitest';
import { readSession } from './session';

const token = (payload: unknown): string =>
	`header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;
const valid = { jti: 's-1', email: 'zoé@example.com', role: 'client', exp: Date.now() / 1000 + 60 };

describe('readSession', () => {
	it('reads who is signed in', () => {
		expect(readSession(token(valid))).toEqual({ id: 's-1', email: 'zoé@example.com', role: 'client' });
	});

	it.each([
		['no cookie', undefined],
		['a broken cookie', 'nonsense'],
		['an expired session', token({ ...valid, exp: Date.now() / 1000 - 1 })],
		['a session without an end', token({ ...valid, exp: undefined })],
		['an unknown role', token({ ...valid, role: 'admin' })]
	])('treats %s as signed out', (_case, cookie) => {
		expect(readSession(cookie)).toBeNull();
	});
});
