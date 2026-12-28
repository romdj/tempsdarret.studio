import { describe, expect, it, vi } from 'vitest';
import { actions } from './+page.server';

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/paraglide/runtime', () => ({ localizeHref: (path: string) => `/en${path}` }));

const open = async (answer: () => Response, session: unknown = null): Promise<{ result: any; set: any; fetch: any }> => {
	const set = vi.fn();
	const fetch = vi.fn(async () => answer());
	const event = {
		params: { token: 'abc' }, cookies: { set }, locals: { session }, fetch,
		request: new Request('http://localhost', { headers: { 'user-agent': 'Safari' } })
	};
	const result = await Promise.resolve(actions['default']?.(event as any)).catch((thrown: unknown) => thrown);
	return { result, set, fetch };
};
const signedIn = (shootId?: string, role = 'client'): Response =>
	Response.json({ data: { accessToken: 'jwt', expiresIn: 7776000, shootId, role } });
const refused = (code: string): Response => Response.json({ code }, { status: 401 });

describe('opening an emailed link', () => {
	it('keeps the device signed in for as long as the session lasts, and opens the gallery', async () => {
		const { result, set, fetch } = await open(() => signedIn('shoot-1'));
		expect(set).toHaveBeenCalledWith('auth_token', 'jwt', { path: '/', maxAge: 7776000 });
		expect(result).toMatchObject({ status: 303, location: '/en/galleries/shoot-1' });
		expect(fetch).toHaveBeenCalledWith('http://localhost:8000/api/v1/magic-links/abc', {
			headers: { 'user-agent': 'Safari' }
		});
	});

	it('opens the list when the link is for no shoot in particular', async () => {
		expect((await open(() => signedIn())).result).toMatchObject({ location: '/en/galleries' });
	});

	it('opens the studio for the photographer', async () => {
		expect((await open(() => signedIn(undefined, 'photographer'))).result).toMatchObject({ location: '/en/dashboard' });
	});

	it.each(['EXPIRED', 'USED', 'REPLACED', 'INVALID'])('says why a link is refused: %s', async (code) => {
		const { result, set } = await open(() => refused(code));
		expect(result).toMatchObject({ status: 401, data: { refusal: code } });
		expect(set).not.toHaveBeenCalled();
	});

	it('lets someone still signed in reuse their old email', async () => {
		expect((await open(() => refused('USED'), { id: 's', role: 'client' })).result).toMatchObject({ location: '/en/galleries' });
	});

	it.each([
		['cannot be reached', (): Response => { throw new Error('down'); }],
		['is overloaded', (): Response => Response.json({ message: 'slow down' }, { status: 429 })]
	])('asks to try again when the backend %s', async (_case, answer) => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		expect((await open(answer)).result).toMatchObject({ status: 503, data: { refusal: 'UNAVAILABLE' } });
	});
});
