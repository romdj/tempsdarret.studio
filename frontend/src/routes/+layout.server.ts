import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals: { session } }) => ({
	session: session && { email: session.email, role: session.role }
});
