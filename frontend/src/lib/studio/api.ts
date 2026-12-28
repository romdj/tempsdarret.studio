import { data, request, type Shoot } from '$lib/api';

/** What only the photographer may call. */

type Fetch = typeof fetch;

export interface StoredFile {
	id: string;
	filename: string;
	size: number;
	processingStatus: 'pending' | 'processing' | 'completed' | 'failed';
}

export interface Invitation {
	id: string;
	clientEmail: string;
	role: 'client' | 'guest';
	createdAt: string;
}

export interface Device {
	id: string;
	/** The browser's user agent. */
	device: string;
	signedInAt: string;
}

export interface Email {
	id: string;
	recipient: string;
	type: string;
	shootId: string | null;
	status: 'pending' | 'sent' | 'failed' | 'simulated';
	createdAt: string;
	sentAt: string | null;
}

export interface ShootDetails {
	title: string;
	scheduledDate?: string;
	location?: string;
	language: 'fr' | 'en';
}

export const createShoot = async (
	details: ShootDetails & { clientEmail: string; photographerId: string }
): Promise<Shoot> => data(request('/shoots', { method: 'POST', body: details }));

export const updateShoot = async (id: string, body: Partial<ShootDetails>): Promise<Shoot> =>
	data(request(`/shoots/${encodeURIComponent(id)}`, { method: 'PATCH', body }));

/** Opens the gallery and emails everyone who has access. */
export const deliverShoot = async (id: string): Promise<Shoot> =>
	data(request(`/shoots/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status: 'delivered' } }));

/** Erases the shoot with its files, ZIPs, links and emails. */
export const deleteShoot = async (id: string): Promise<void> => {
	await request(`/shoots/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

const filePage = async (
	query: Record<string, string>, send: Fetch
): Promise<{ data: StoredFile[]; pagination: { total: number; pages: number } }> =>
	(await request(`/files?${new URLSearchParams(query)}`, { fetch: send })).json();

export const listFiles = async (shootId: string, send: Fetch = fetch): Promise<StoredFile[]> => {
	const files = new Map<string, StoredFile>();
	for (let page = 1, pages = 1; page <= pages; page++) {
		const result = await filePage({ shootId, limit: '100', page: String(page) }, send);
		// Newest first: a file that arrives meanwhile pushes one onto the next page
		result.data.forEach((file) => files.set(file.id, file));
		({ pages } = result.pagination);
	}
	return [...files.values()];
};

/** How many files still wait for their web sizes. */
export const countPreparing = async (shootId: string): Promise<number> => {
	const counts = await Promise.all(['pending', 'processing'].map(async (processingStatus) =>
		(await filePage({ shootId, processingStatus, limit: '1' }, fetch)).pagination.total));
	return counts.reduce((sum, count) => sum + count, 0);
};

export const deleteFile = async (id: string): Promise<void> => {
	await request(`/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

/** Everyone with access, once each: a new link adds an invitation for the same person. */
export const listPeople = async (shootId: string, send: Fetch): Promise<Invitation[]> => {
	const query = new URLSearchParams({ shootId, limit: '100' });
	const invitations = await data<Invitation[]>(request(`/invitations?${query}`, { fetch: send }));
	return invitations.filter(({ clientEmail, role }, index) =>
		index === invitations.findIndex((other) => other.clientEmail === clientEmail && other.role === role));
};

export const sendNewLink = async (shootId: string, { clientEmail, role }: Invitation): Promise<void> => {
	await (role === 'guest'
		? request('/invitations/guests', { method: 'POST', body: { shootId, email: clientEmail } })
		: request('/invitations', { method: 'POST', body: { shootId, clientEmail } }));
};

export const removeGuest = async (id: string): Promise<void> => {
	await request(`/invitations/guests/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

export const listDevices = async (email: string): Promise<Device[]> =>
	data(request(`/sessions?${new URLSearchParams({ email })}`));

export const signOutDevice = async (id: string): Promise<void> => {
	await request(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

export const listEmails = async (query: { shootId?: string; status?: Email['status'] }, send: Fetch): Promise<Email[]> =>
	data(request(`/emails?${new URLSearchParams(query)}`, { fetch: send }));

export const retryEmail = async (id: string): Promise<void> => {
	await request(`/emails/${encodeURIComponent(id)}/retry`, { method: 'POST' });
};
