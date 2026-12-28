<script lang="ts">
	import { setFavourite, type Photo } from '$lib/api';
	import { m } from '$lib/paraglide/messages';

	let { shootId, photo }: { shootId: string; photo: Photo } = $props();

	let saving = $state(false);
	let failed = $state(false);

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
	class="btn btn-sm" onclick={toggle} disabled={saving} aria-pressed={photo.isFavourite}
	aria-label={photo.isFavourite ? m.favourite_remove() : m.favourite_add()}
	title={photo.isFavourite ? m.favourite_remove() : m.favourite_add()}
>{photo.isFavourite ? '♥' : '♡'}</button>
{#if failed}<span role="alert">{m.favourite_failed()}</span>{/if}
