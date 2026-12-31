import { describe, expect, it, vi } from 'vitest';
import { Uploader, type Send } from './uploader.svelte';

const file = (name: string, size = 3): File => new File(['x'.repeat(size)], name);
const nothing = async (): Promise<[]> => [];

describe('Uploader', () => {
	it('sends three files at a time until all are sent', async () => {
		let running = 0;
		let most = 0;
		const send: Send = async () => {
			most = Math.max(most, ++running);
			await new Promise((resolve) => setTimeout(resolve, 1));
			running--;
		};
		const uploader = new Uploader('s', send, nothing);
		await uploader.add(Array.from({ length: 8 }, (_, index) => file(`DSC_${index}.jpg`)));
		expect(uploader.isActive).toBe(true);
		await vi.waitFor(() => { expect(uploader.sent).toBe(8); });
		expect(most).toBe(3);
		expect(uploader.isActive).toBe(false);
	});

	it('sends only what is missing when the same folder is chosen again', async () => {
		const send = vi.fn<Send>(async () => undefined);
		const uploader = new Uploader('s', send, async () => [{ filename: 'DSC_1.jpg', size: 3 }]);
		await uploader.add([file('DSC_1.jpg'), file('DSC_1.jpg', 9), file('DSC_2.NEF'), file('.DS_Store'), file('notes.pdf')]);
		await vi.waitFor(() => { expect(uploader.sent).toBe(2); });
		expect(send.mock.calls.map(([, sent]) => `${sent.name} ${sent.size}`)).toEqual(['DSC_1.jpg 9', 'DSC_2.NEF 3']);
		expect(uploader.skipped).toBe(1);
		expect(uploader.unsupported).toEqual(['notes.pdf']);
	});

	it('sends a failed file again, unless it had arrived after all', async () => {
		const stored: { filename: string; size: number }[] = [];
		const send = vi.fn<Send>(async () => { throw new Error('offline'); });
		const uploader = new Uploader('s', send, async () => stored);
		await uploader.add([file('DSC_1.jpg'), file('DSC_2.jpg')]);
		await vi.waitFor(() => { expect(uploader.failed).toHaveLength(2); });

		stored.push({ filename: 'DSC_1.jpg', size: 3 });
		send.mockClear();
		send.mockResolvedValue(undefined);
		await uploader.resend();
		await vi.waitFor(() => { expect(uploader.sent).toBe(2); });
		expect(send.mock.calls.map(([, sent]) => sent.name)).toEqual(['DSC_2.jpg']);
	});

	it('keeps the files chosen while the service is down, to send them later', async () => {
		const send = vi.fn<Send>(async () => undefined);
		const stored = vi.fn(nothing).mockRejectedValueOnce(new Error('offline'));
		const uploader = new Uploader('s', send, stored);
		await uploader.add([file('DSC_1.jpg'), file('DSC_2.jpg')]);
		expect(uploader.failed).toHaveLength(2);
		expect(send).not.toHaveBeenCalled();

		await uploader.resend();
		await vi.waitFor(() => { expect(uploader.sent).toBe(2); });
	});
});
