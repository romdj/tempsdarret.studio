<script lang="ts">
	import { photoUrl } from '$lib/api';
	import FavouriteButton from '$lib/components/FavouriteButton.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const photo = $derived(data.gallery?.photos[data.index]);
	const previous = $derived(data.gallery?.photos[data.index - 1]);
	const next = $derived(data.gallery?.photos[data.index + 1]);
</script>

<svelte:head>
	<title>{photo?.filename ?? m.my_galleries()} · Temps d’Arrêt</title>
</svelte:head>

{#if data.gallery && photo}
	{@const { shoot, viewer } = data.gallery}
	<nav class="mb-4 flex flex-wrap gap-4">
		<a href={localizeHref(`/galleries/${shoot.id}`)} class="link mr-auto">{shoot.title}</a>
		{#if previous}<a href={localizeHref(`/galleries/${shoot.id}/${previous.id}`)} class="link">{m.previous()}</a>{/if}
		{#if next}<a href={localizeHref(`/galleries/${shoot.id}/${next.id}`)} class="link">{m.next()}</a>{/if}
	</nav>
	{#key photo.id}
		<img
			src={photoUrl(photo.id, 'high')} width={photo.width} height={photo.height} alt={photo.filename}
			class="mx-auto max-h-[80vh] w-auto object-contain"
		/>
		<p class="mt-4 flex items-center gap-4">
			{#if viewer !== 'guest'}<FavouriteButton shootId={shoot.id} {photo} />{/if}
			<a href={photoUrl(photo.id, viewer === 'guest' ? 'high' : 'original')} download class="btn btn-sm">
				{m.download_photo()}
			</a>
		</p>
	{/key}
{/if}
