import { redirect } from '@sveltejs/kit';
import { localizeHref } from '$lib/paraglide/runtime';

/**
 * Calls from the browser to the backend. They go to /api on the website's own
 * address, so the browser sends the session cookie and no script ever sees it.
 */

export interface Shoot {
	id: string;
	title: string;
	status: 'planned' | 'in_progress' | 'completed' | 'delivered' | 'archived';
	scheduledDate?: string;
	location?: string;
	clientEmail?: string;
	language?: 'fr' | 'en';
}

export interface Photo {
	id: string;
	filename: string;
	width: number;
	height: number;
	/** Missing for guests, who cannot choose favourites. */
	isFavourite?: boolean;
}

export interface Gallery {
	shoot: Shoot;
	viewer: 'photographer' | 'client' | 'guest';
	photos: Photo[];
}

export type ArchiveType = 'jpeg' | 'raw';

export interface Archive {
	id: string;
	shootId: string;
	type: ArchiveType | 'complete';
	size: number;
	status: 'pending' | 'processing' | 'completed' | 'failed';
	expiresAt?: string;
}

/** Someone a client shares their gallery with. */
export interface Guest {
	id: string;
	email: string;
	invitedAt: string;
}

export interface Device {
	id: string;
	/** The browser's user agent. */
	device: string;
	signedInAt: string;
	/** The one this page is open on. */
	isCurrent: boolean;
}

export class ApiError extends Error {
	constructor(readonly status: number, readonly code?: string) {
		super(`The API answered ${status}`);
		this.name = 'ApiError';
	}
}

type Fetch = typeof fetch;

export const request = async (
	path: string, { fetch: send = fetch, method = 'GET', body }: { fetch?: Fetch; method?: string; body?: unknown } = {}
): Promise<Response> => {
	const response = await send(`/api/v1${path}`, {
		method,
		...(body !== undefined && {
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		})
	});
	if (!response.ok) {
		const { code } = await response.json().catch(() => ({})) as { code?: unknown };
		throw new ApiError(response.status, typeof code === 'string' ? code : undefined);
	}
	return response;
};

/** For the load functions of signed-in pages: an ended session leads to the sign-in page. */
export const orSignIn = async <T>(call: Promise<T>): Promise<T> => {
	try {
		return await call;
	} catch (error) {
		if (error instanceof ApiError && error.status === 401) {
			redirect(303, localizeHref('/login'));
		}
		throw error;
	}
};

export const data = async <T>(response: Promise<Response>): Promise<T> =>
	((await (await response).json()) as { data: T }).data;

export const isOpen = ({ status }: Shoot): boolean => status === 'delivered' || status === 'archived';

export const listShoots = async (send: Fetch): Promise<Shoot[]> => {
	const shoots: Shoot[] = [];
	for (let page = 1, pages = 1; page <= pages; page++) {
		const response = await request(`/shoots?limit=100&page=${page}`, { fetch: send });
		const body = await response.json() as { data: Shoot[]; meta: { totalPages: number } };
		shoots.push(...body.data);
		pages = body.meta.totalPages;
	}
	return shoots;
};

/** The open galleries a client shared with this person. */
export const listShared = async (send: Fetch): Promise<Shoot[]> =>
	data(request('/shoots/shared', { fetch: send }));

export const getShoot = async (id: string, send: Fetch): Promise<Shoot> =>
	data(request(`/shoots/${encodeURIComponent(id)}`, { fetch: send }));

export const getGallery = async (id: string, send: Fetch): Promise<Gallery> =>
	data(request(`/shoots/${encodeURIComponent(id)}/gallery`, { fetch: send }));

export const setFavourite = async (shootId: string, photoId: string, isFavourite: boolean): Promise<void> => {
	await request(`/shoots/${encodeURIComponent(shootId)}/favourites/${encodeURIComponent(photoId)}`, {
		method: isFavourite ? 'PUT' : 'DELETE'
	});
};

/** The kinds of file a shoot can be downloaded in. */
export const archiveTypes = async (shootId: string, send: Fetch): Promise<ArchiveType[]> => {
	const has = async (type: ArchiveType): Promise<boolean> => {
		const query = new URLSearchParams({ shootId, type, limit: '1' });
		const response = await request(`/files?${query}`, { fetch: send });
		return ((await response.json()) as { pagination: { total: number } }).pagination.total > 0;
	};
	const [jpeg, raw] = await Promise.all([has('jpeg'), has('raw')]);
	return [...(jpeg ? ['jpeg' as const] : []), ...(raw ? ['raw' as const] : [])];
};

export const requestArchive = async (shootId: string, type: ArchiveType): Promise<Archive> =>
	data(request('/files/archives', { method: 'POST', body: { shootId, type } }));

export const getArchive = async (id: string): Promise<Archive> =>
	data(request(`/files/archives/${encodeURIComponent(id)}`));

export const archiveUrl = (id: string): string => `/api/v1/files/archives/${encodeURIComponent(id)}/download`;

export const photoUrl = (id: string, size: 'original' | 'high' | 'medium' | 'thumb'): string =>
	`/api/v1/files/${encodeURIComponent(id)}/download?resolution=${size}`;

export const listGuests = async (shootId: string, send: Fetch): Promise<Guest[]> =>
	data(request(`/invitations/guests?${new URLSearchParams({ shootId })}`, { fetch: send }));

/** Invites someone, or sends a new link to someone already invited. */
export const inviteGuest = async (shootId: string, email: string): Promise<Guest> =>
	data(request('/invitations/guests', { method: 'POST', body: { shootId, email } }));

export const removeGuest = async (id: string): Promise<void> => {
	await request(`/invitations/guests/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

/** One's own devices. The photographer can name someone else. */
export const listDevices = async (email?: string, send?: Fetch): Promise<Device[]> =>
	data(request(`/sessions${email ? `?${new URLSearchParams({ email })}` : ''}`, send ? { fetch: send } : {}));

export const signOutDevice = async (id: string): Promise<void> => {
	await request(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
};
