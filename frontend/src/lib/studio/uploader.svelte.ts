import { listFiles } from './api';

const AT_ONCE = 3;
const MAX_SIZE = 1024 ** 3;
const SUPPORTED = new Set([
	'jpg', 'jpeg', 'png',
	'cr2', 'cr3', 'nef', 'nrw', 'arw', 'orf', 'dng', 'rwl', '3fr', 'fff', 'iiq',
	'mp4', 'mov', 'xmp', 'psd', 'psb', 'cos', 'col', 'afphoto', 'xcf'
]);
export const ACCEPT = [...SUPPORTED].map((extension) => `.${extension}`).join(',');

interface Upload {
	file: File;
	status: 'waiting' | 'sending' | 'sent' | 'failed';
	sentBytes: number;
}

export type Send = (shootId: string, file: File, onProgress: (bytes: number) => void) => Promise<void>;

const keyOf = (name: string, size: number): string => `${name}/${size}`;

/** One file per request, so a lost connection costs one photo and not the batch. */
const sendFile: Send = async (shootId, file, onProgress) => new Promise((resolve, reject) => {
	const form = new FormData();
	form.append('shootId', shootId); // The service wants it before the file
	form.append('file', file);
	// fetch cannot report how much of an upload has gone
	const xhr = new XMLHttpRequest();
	xhr.upload.onprogress = ({ loaded }): void => onProgress(Math.min(loaded, file.size));
	xhr.onload = (): void => xhr.status === 201 ? resolve() : reject(new Error(`Upload answered ${xhr.status}`));
	xhr.onerror = (): void => reject(new Error('Upload interrupted'));
	xhr.open('POST', '/api/v1/files');
	xhr.send(form);
});

/** Sends a shoot's files a few at a time, and knows which are already there. */
export class Uploader {
	uploads = $state<Upload[]>([]);
	skipped = $state(0);
	unsupported = $state<string[]>([]);
	tooLarge = $state<string[]>([]);

	readonly sent = $derived(this.uploads.filter(({ status }) => status === 'sent').length);
	readonly failed = $derived(this.uploads.filter(({ status }) => status === 'failed'));
	readonly isActive = $derived(this.uploads.some(({ status }) => status === 'waiting' || status === 'sending'));
	readonly bytesLeft = $derived(this.uploads.reduce((sum, { status, file, sentBytes }) =>
		status === 'waiting' || status === 'sending' ? sum + file.size - sentBytes : sum, 0));

	private sending = 0;

	constructor(
		private readonly shootId: string,
		private readonly send: Send = sendFile,
		private readonly stored: (shootId: string) => Promise<{ filename: string; size: number }[]> = listFiles
	) {}

	/** Choosing the same folder again after an interruption sends only what is missing. */
	async add(files: File[]): Promise<void> {
		if (!this.isActive) {
			this.uploads = this.failed;
			this.skipped = 0;
		}
		const visible = files.filter(({ name }) => !name.startsWith('.'));
		const isSupported = ({ name }: File): boolean => SUPPORTED.has(name.split('.').pop()?.toLowerCase() ?? '');
		this.unsupported = visible.filter((file) => !isSupported(file)).map(({ name }) => name);
		this.tooLarge = visible.filter((file) => isSupported(file) && file.size > MAX_SIZE).map(({ name }) => name);
		const wanted = visible.filter((file) => isSupported(file) && file.size <= MAX_SIZE);

		// Without the list, nothing is sent: resending looks at it again
		const stored = await this.storedKeys().catch(() => undefined);
		const known = stored ?? new Set<string>();
		this.uploads.filter(({ status }) => status !== 'failed').forEach(({ file }) => known.add(keyOf(file.name, file.size)));
		for (const file of wanted) {
			const key = keyOf(file.name, file.size);
			if (known.has(key)) {
				this.skipped++;
				continue;
			}
			known.add(key);
			// Chosen again after failing: the new choice replaces the old one
			this.uploads = this.uploads.filter((upload) => keyOf(upload.file.name, upload.file.size) !== key);
			this.uploads.push({ file, status: stored ? 'waiting' : 'failed', sentBytes: 0 });
		}
		this.fill();
	}

	async resend(): Promise<void> {
		// An upload can arrive although its answer was lost
		const known = await this.storedKeys();
		for (const upload of this.failed) {
			upload.sentBytes = 0;
			upload.status = known.has(keyOf(upload.file.name, upload.file.size)) ? 'sent' : 'waiting';
		}
		this.fill();
	}

	private async storedKeys(): Promise<Set<string>> {
		return new Set((await this.stored(this.shootId)).map(({ filename, size }) => keyOf(filename, size)));
	}

	private fill(): void {
		while (this.sending < AT_ONCE) {
			const next = this.uploads.find(({ status }) => status === 'waiting');
			if (!next) {
				return;
			}
			void this.start(next);
		}
	}

	private async start(upload: Upload): Promise<void> {
		this.sending++;
		upload.status = 'sending';
		try {
			await this.send(this.shootId, upload.file, (bytes) => { upload.sentBytes = bytes; });
			upload.status = 'sent';
		} catch {
			upload.status = 'failed';
		} finally {
			this.sending--;
			this.fill();
		}
	}
}
