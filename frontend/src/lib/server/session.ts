/** The services read this cookie too, because an <img> cannot send a header. */
export const SESSION_COOKIE = 'auth_token';

export interface Session {
	id: string;
	email: string;
	role: 'client' | 'photographer';
}

/**
 * Who the cookie says is signed in, to choose what a page shows. The signature
 * is not checked here: the services check it on every call, so a forged cookie
 * opens an empty page and nothing else.
 */
export const readSession = (token: string | undefined): Session | null => {
	try {
		const payload = JSON.parse(Buffer.from(token?.split('.')[1] ?? '', 'base64url').toString());
		const { jti: id, email, role, exp } = payload;
		if (typeof id !== 'string' || typeof email !== 'string' || !(exp * 1000 > Date.now())) {
			return null;
		}
		return role === 'client' || role === 'photographer' ? { id, email, role } : null;
	} catch {
		return null;
	}
};
