<script lang="ts">
	import { beforeNavigate, invalidateAll } from '$app/navigation';
	import { photoUrl, type Gallery, type Photo } from '$lib/api';
	import { formatSize } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { countPreparing, deleteFile, type StoredFile } from './api';
	import { ACCEPT, type Uploader } from './uploader.svelte';

	interface Props {
		shootId: string;
		gallery: Gallery;
		files: StoredFile[];
		uploader: Uploader;
		preparing: number;
	}
	let { shootId, gallery, files, uploader, preparing = $bindable() }: Props = $props();

	let problem = $state('');
	const unreadable = $derived(files.filter(({ processingStatus }) => processingStatus === 'failed'));

	const add = async (chosen: File[]): Promise<void> => {
		problem = '';
		try {
			await uploader.add(chosen);
		} catch {
			problem = m.action_failed();
		}
	};
	const choose = async (event: Event & { currentTarget: HTMLInputElement }): Promise<void> => {
		const input = event.currentTarget;
		const chosen = [...(input.files ?? [])];
		input.value = ''; // so the same files can be chosen again
		await add(chosen);
	};
	const drop = async (event: DragEvent): Promise<void> => {
		event.preventDefault();
		await add([...(event.dataTransfer?.files ?? [])]);
	};
	const resend = async (): Promise<void> => {
		problem = '';
		try {
			await uploader.resend();
		} catch {
			problem = m.action_failed();
		}
	};

	// Follows the web sizes being made, then shows the new images
	$effect(() => {
		if (!uploader.isActive && preparing === 0) {
			return;
		}
		const timer = setInterval(async () => {
			try {
				const count = await countPreparing(shootId);
				if (count === 0 && !uploader.isActive) {
					await invalidateAll();
					// The gallery learns about the last images a moment later
					setTimeout(() => void invalidateAll(), 3000);
				}
				preparing = count;
			} catch {
				// Asked again at the next tick
			}
		}, 3000);
		return () => clearInterval(timer);
	});
	// The files just sent count as being prepared until the service says otherwise
	$effect(() => {
		if (uploader.isActive) {
			return () => { preparing = Math.max(preparing, 1); };
		}
	});

	beforeNavigate(({ to, type, cancel }) => {
		const isStaying = to?.route.id === '/(admin)/shoots/[id]' && to.params?.['id'] === shootId;
		if (uploader.isActive && !isStaying && (type === 'leave' || !confirm(m.upload_leave()))) {
			cancel();
		}
	});

	const stem = (filename: string): string => filename.replace(/\.[^.]+$/, '').toLowerCase();

	const remove = async (doomed: StoredFile[]): Promise<void> => {
		if (doomed.length === 0 || !confirm(m.delete_confirm({ names: doomed.map(({ filename }) => filename).join(', ') }))) {
			return;
		}
		problem = '';
		try {
			for (const file of doomed) {
				await deleteFile(file.id);
			}
		} catch {
			problem = m.action_failed();
		}
		await invalidateAll();
		// The gallery learns about it a moment later
		setTimeout(() => void invalidateAll(), 1500);
	};
	// The RAW file and settings of an image go with it, or the RAW would take its place
	const removePhoto = async (photo: Photo): Promise<void> =>
		remove(files.filter(({ filename }) => stem(filename) === stem(photo.filename)));
</script>

<div role="group" aria-label={m.tab_images()} class="mb-8 space-y-3 border border-dashed border-ink bg-lake/40 p-6" ondragover={(event) => event.preventDefault()} ondrop={drop}>
	<label class="field">
		<span>{m.upload_label()}</span>
		<input type="file" multiple accept={ACCEPT} onchange={choose} class="block w-full text-base file:mr-4 file:border file:border-solid file:border-ink file:bg-transparent file:px-4 file:py-2 file:font-label file:text-[13px] file:uppercase file:tracking-[.15em]" />
	</label>
	<p>{m.upload_drop()}</p>
	<div aria-live="polite">
		{#if uploader.isActive}
			<p>{m.upload_progress({ done: uploader.sent, total: uploader.uploads.length, size: formatSize(uploader.bytesLeft) })}</p>
		{:else if uploader.sent > 0}
			<p>{m.upload_done({ total: uploader.sent })}</p>
		{/if}
		{#if preparing > 0 && !uploader.isActive}<p>{m.preparing({ count: preparing })}</p>{/if}
		{#if uploader.skipped > 0}<p>{m.upload_skipped({ count: uploader.skipped })}</p>{/if}
	</div>
	{#if uploader.unsupported.length > 0}<p role="alert">{m.upload_unsupported({ names: uploader.unsupported.join(', ') })}</p>{/if}
	{#if uploader.tooLarge.length > 0}<p role="alert">{m.upload_too_large({ names: uploader.tooLarge.join(', ') })}</p>{/if}
	{#if uploader.failed.length > 0}
		<p role="alert">
			{m.upload_failed({ count: uploader.failed.length, names: uploader.failed.map(({ file }) => file.name).join(', ') })}
		</p>
		<button class="btn btn-sm" onclick={resend}>{m.upload_resend()}</button>
	{/if}
	{#if unreadable.length > 0}
		<p role="alert">{m.unreadable({ names: unreadable.map(({ filename }) => filename).join(', ') })}</p>
		<button class="btn btn-sm" onclick={async () => remove(unreadable)}>{m.delete()}</button>
	{/if}
	{#if problem}<p role="alert">{problem}</p>{/if}
</div>

<p class="mb-4">{m.image_count({ images: gallery.photos.length, files: files.length })}</p>
<ul class="grid grid-cols-2 items-end gap-4 md:grid-cols-4 lg:grid-cols-6">
	{#each gallery.photos as photo (photo.id)}
		<li>
			<img
				src={photoUrl(photo.id, 'thumb')} width={photo.width} height={photo.height}
				alt={photo.filename} loading="lazy" class="h-auto w-full"
			/>
			<p class="flex flex-wrap items-center gap-2">
				<span class="mr-auto break-all">{photo.filename}</span>
				{#if photo.isFavourite}<span role="img" aria-label={m.client_favourite()} title={m.client_favourite()}>♥</span>{/if}
				<button class="btn btn-xs" aria-label="{m.delete()} {photo.filename}" onclick={async () => removePhoto(photo)}>
					{m.delete()}
				</button>
			</p>
		</li>
	{/each}
</ul>
