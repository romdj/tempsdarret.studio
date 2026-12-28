<script lang="ts">
	import { setFavourite, type Photo } from '$lib/api';
	import { m } from '$lib/paraglide/messages';

	let { shootId, photo, isOnPhoto = false }: { shootId: string; photo: Photo; isOnPhoto?: boolean } = $props();

	let saving = $state(false);
	let failed = $state(false);

	const label = $derived(photo.isFavourite ? m.favourite_remove() : m.favourite_add());

	const toggle = async (): Promise<void> => {
		const wanted = !photo.isFavourite;
		saving = true;
		failed = false;
		try {
			await setFavourite(shootId, photo.id, wanted);
			photo.isFavourite = wanted;
		} catch {
			failed = true;
		} finally {
			saving = false;
		}
	};
</script>

<button
	class={isOnPhoto
		? `absolute right-2.5 top-0 grid h-[54px] w-11 place-items-center text-ink ${photo.isFavourite ? 'bg-tab' : 'bg-cream'}`
		: `btn flex items-center gap-3 ${photo.isFavourite ? '!bg-tab' : ''}`}
	onclick={toggle} disabled={saving} aria-pressed={photo.isFavourite} aria-label={label} title={label}
>
	<svg
		aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill={photo.isFavourite ? 'currentColor' : 'none'}
		stroke="currentColor" stroke-width="1.4"
	><path d="M4 2h10v14l-5-4-5 4z" /></svg>
	{#if !isOnPhoto}{label}{/if}
</button>
{#if failed}<span role="alert" class:absolute={isOnPhoto} class="inset-x-0 bottom-0 bg-cream p-2 text-base">{m.favourite_failed()}</span>{/if}
