<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ApiError, archiveUrl, getArchive, requestArchive, type Archive, type ArchiveType } from '$lib/api';
	import { formatDate, formatSize } from '$lib/format';
	import { m } from '$lib/paraglide/messages';

	let { shootId, types }: { shootId: string; types: ArchiveType[] } = $props();

	let archive = $state<Archive>();
	let problem = $state<'gone' | 'failed' | 'unavailable'>();
	let asking = $state(false);

	// In the address, so the ZIP survives a reload and the email can link to it
	const zipId = $derived(page.url.searchParams.get('zip'));

	const ask = async (type: ArchiveType): Promise<void> => {
		asking = true;
		problem = undefined;
		try {
			const { id } = await requestArchive(shootId, type);
			await goto(`?zip=${encodeURIComponent(id)}`, { replaceState: true, noScroll: true, keepFocus: true });
		} catch {
			problem = 'unavailable';
		} finally {
			asking = false;
		}
	};

	$effect(() => {
		const id = zipId;
		archive = undefined;
		if (!id) {
			return;
		}
		problem = undefined;
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let wait = 1000;

		const check = async (): Promise<void> => {
			try {
				const latest = await getArchive(id);
				if (stopped) {
					return;
				}
				if (latest.shootId !== shootId || (latest.expiresAt && new Date(latest.expiresAt) <= new Date())) {
					problem = 'gone';
					return;
				}
				problem = undefined;
				archive = latest;
				if (latest.status === 'completed') {
					return;
				}
				if (latest.status === 'failed') {
					problem = 'failed';
					return;
				}
			} catch (error) {
				if (stopped) {
					return;
				}
				if (error instanceof ApiError && error.status === 404) {
					archive = undefined;
					problem = 'gone';
					return;
				}
				problem = 'unavailable';
			}
			// A large shoot takes minutes to pack
			wait = Math.min(wait * 1.5, 15_000);
			timer = setTimeout(() => void check(), wait);
		};
		void check();
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	});

	const isReady = $derived(archive?.status === 'completed');
	const isWaiting = $derived(archive?.status === 'pending' || archive?.status === 'processing');
	const problems = { gone: m.zip_gone, failed: m.zip_failed, unavailable: m.error_unavailable };
</script>

<section class="mt-4 space-y-4" aria-live="polite">
	<h2 class="label-caps">{m.zip_title()}</h2>
	{#if isReady && archive}
		<p>
			<a href={archiveUrl(archive.id)} download class="btn btn-primary">
				{m.zip_download({ size: formatSize(archive.size) })}
			</a>
		</p>
		<p class="italic">
			{#if archive.expiresAt}{m.zip_until({ date: formatDate(archive.expiresAt) })}{/if}
		</p>
	{:else if isWaiting}
		<p class="mx-auto max-w-[560px] italic">{m.zip_preparing()}</p>
	{/if}
	{#if problem}<p role="alert">{problems[problem]()}</p>{/if}
	<p class="flex flex-wrap justify-center gap-2.5">
		{#each types as type (type)}
			{#if !archive || archive.type !== type || problem === 'failed'}
				<button class="btn" disabled={asking || (isWaiting && !problem)} onclick={async () => ask(type)}>
					{type === 'raw' ? m.zip_ask_raw() : m.zip_ask_jpeg()}
				</button>
			{/if}
		{/each}
	</p>
</section>
