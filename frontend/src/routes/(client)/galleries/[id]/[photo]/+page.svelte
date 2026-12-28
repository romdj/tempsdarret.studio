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
	<nav class="flex flex-wrap items-center gap-x-7 bg-lake px-page py-2">
		<a href={localizeHref(`/galleries/${shoot.id}`)} class="link-caps mr-auto">{shoot.title}</a>
		<span class="flex gap-x-7">
			{#if previous}<a href={localizeHref(`/galleries/${shoot.id}/${previous.id}`)} class="link-caps">{m.previous()}</a>{/if}
			{#if next}<a href={localizeHref(`/galleries/${shoot.id}/${next.id}`)} class="link-caps">{m.next()}</a>{/if}
		</span>
	</nav>
	{#key photo.id}
		<img
			src={photoUrl(photo.id, 'high')} width={photo.width} height={photo.height} alt={photo.filename}
			class="mx-auto max-h-[calc(100vh-210px)] min-h-[240px] w-auto object-contain md:mt-6"
		/>
		<p class="flex flex-wrap items-center justify-center gap-3 px-page pb-12 pt-6">
			{#if viewer !== 'guest'}<FavouriteButton shootId={shoot.id} {photo} />{/if}
			<a href={photoUrl(photo.id, viewer === 'guest' ? 'high' : 'original')} download class="btn">
				{m.download_photo()}
			</a>
		</p>
	{/key}
{/if}
