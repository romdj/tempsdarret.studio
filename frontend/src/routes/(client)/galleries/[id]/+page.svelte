<script lang="ts">
	import { photoUrl } from '$lib/api';
	import FavouriteButton from '$lib/components/FavouriteButton.svelte';
	import ZipDownload from '$lib/components/ZipDownload.svelte';
	import { formatDate } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let onlyFavourites = $state(false);
	const photos = $derived(data.gallery?.photos ?? []);
	const favourites = $derived(photos.filter((photo) => photo.isFavourite));
	const shown = $derived(onlyFavourites ? favourites : photos);
</script>

<svelte:head>
	<title>{data.gallery?.shoot.title ?? m.my_galleries()} · Temps d’Arrêt</title>
</svelte:head>

{#if data.gallery}
	{@const { shoot, viewer } = data.gallery}
	<h1 class="text-3xl">{shoot.title}</h1>
	{#if shoot.scheduledDate}<p>{formatDate(shoot.scheduledDate)}</p>{/if}

	{#if data.archiveTypes.length > 0}
		<ZipDownload shootId={shoot.id} types={data.archiveTypes} />
	{/if}

	{#if viewer !== 'guest'}
		<p class="my-4 flex gap-4">
			<button aria-pressed={!onlyFavourites} class:font-semibold={!onlyFavourites} onclick={() => { onlyFavourites = false; }}>
				{m.show_all({ count: photos.length })}
			</button>
			<button aria-pressed={onlyFavourites} class:font-semibold={onlyFavourites} onclick={() => { onlyFavourites = true; }}>
				{viewer === 'client'
					? m.show_my_favourites({ count: favourites.length })
					: m.show_favourites({ count: favourites.length })}
			</button>
		</p>
	{/if}

	{#if shown.length === 0}
		<p>{onlyFavourites ? m.no_favourites() : m.no_photos()}</p>
	{/if}
	<ul class="grid grid-cols-2 items-end gap-4 md:grid-cols-3 lg:grid-cols-4">
		{#each shown as photo (photo.id)}
			<li>
				<a href={localizeHref(`/galleries/${shoot.id}/${photo.id}`)}>
					<img
						src={photoUrl(photo.id, 'thumb')}
						srcset="{photoUrl(photo.id, 'thumb')} 400w, {photoUrl(photo.id, 'medium')} 1200w"
						sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
						width={photo.width} height={photo.height} alt={photo.filename} loading="lazy"
						class="h-auto w-full"
					/>
				</a>
				{#if viewer !== 'guest'}<FavouriteButton shootId={shoot.id} {photo} />{/if}
			</li>
		{/each}
	</ul>
{/if}
