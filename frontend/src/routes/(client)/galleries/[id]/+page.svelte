<script lang="ts">
	import { photoUrl } from '$lib/api';
	import FavouriteButton from '$lib/components/FavouriteButton.svelte';
	import ZipDownload from '$lib/components/ZipDownload.svelte';
	import { formatDay } from '$lib/format';
	import PhotoFlow from '$lib/look/PhotoFlow.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { srcsetOf } from '$lib/pictures';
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
	<section class="flex flex-col items-center gap-3 bg-lake px-page py-[clamp(44px,5vw,72px)] text-center">
		<h1 class="display display-xl">{shoot.title}</h1>
		{#if shoot.scheduledDate}<p class="italic">{formatDay(shoot.scheduledDate)}</p>{/if}
		<p class="italic">{m.photos_by_romain()}</p>
		{#if data.archiveTypes.length > 0}
			<ZipDownload shootId={shoot.id} types={data.archiveTypes} />
		{/if}
		{#if viewer === 'client'}
			<p><a href={localizeHref(`/galleries/${shoot.id}/guests`)} class="link-caps underline">{m.share_gallery()}</a></p>
		{/if}
	</section>

	<section aria-label={m.tab_images()} class="px-[clamp(6px,3vw,48px)] pb-20 pt-[18px]">
		{#if viewer !== 'guest'}
			<p class="mb-6 flex flex-wrap justify-center gap-x-[34px]">
				<button
					class="label-caps border-b py-3.5 {onlyFavourites ? 'border-transparent' : 'border-ink'}"
					aria-pressed={!onlyFavourites} onclick={() => { onlyFavourites = false; }}
				>{m.show_all({ count: photos.length })}</button>
				<button
					class="label-caps border-b py-3.5 {onlyFavourites ? 'border-ink' : 'border-transparent'}"
					aria-pressed={onlyFavourites} onclick={() => { onlyFavourites = true; }}
				>
					{viewer === 'client'
						? m.show_my_favourites({ count: favourites.length })
						: m.show_favourites({ count: favourites.length })}
				</button>
			</p>
		{/if}

		{#if shown.length === 0}
			<p class="py-10 text-center italic">{onlyFavourites ? m.no_favourites() : m.no_photos()}</p>
		{/if}
		<PhotoFlow items={shown} key={({ id }) => id} height="clamp(190px, 21vw, 300px)" maxHeight="clamp(420px, 34vw, 480px)">
			{#snippet children(photo)}
				<a href={localizeHref(`/galleries/${shoot.id}/${photo.id}`)} class="block h-full">
					<img
						src={photoUrl(photo.id, 'medium')} srcset={srcsetOf(photo, (size) => photoUrl(photo.id, size))}
						sizes="(min-width: 768px) {Math.round(26 * photo.width / photo.height)}vw, {photo.width > photo.height ? 100 : 60}vw"
						width={photo.width} height={photo.height} alt={photo.filename} loading="lazy"
						class="h-full w-full bg-sand object-cover"
					/>
				</a>
				{#if viewer !== 'guest'}<FavouriteButton shootId={shoot.id} {photo} isOnPhoto />{/if}
			{/snippet}
		</PhotoFlow>
	</section>
{/if}
