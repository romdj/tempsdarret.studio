<script lang="ts">
	import Card from '$lib/look/Card.svelte';
	import Photo from '$lib/look/Photo.svelte';
	import PhotoFlow from '$lib/look/PhotoFlow.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const story = $derived(data.story);
	// A wide first photo opens the page from edge to edge. An upright one would lose too much, and one on its own is shown whole.
	const opening = $derived(story.photos.length > 1 ? story.photos.find((photo, index) => index === 0 && photo.width > photo.height) : undefined);
	const photos = $derived(opening ? story.photos.slice(1) : story.photos);
</script>

<svelte:head>
	<title>{story.title} · Temps d’Arrêt</title>
	{#if story.description}<meta name="description" content={story.description} />{/if}
</svelte:head>

<div class="page flex flex-col items-center gap-4 py-[clamp(36px,4vw,60px)] text-center">
	<a href={localizeHref(`/portfolio/${story.category}`)} class="link-caps">{data.category}</a>
	<h1 class="display display-xl">{story.title}</h1>
	{#if story.description}<p class="max-w-[560px] italic">{story.description}</p>{/if}
</div>

{#key story}
	{#if opening}
		<div class="overflow-hidden">
			<Photo picture={opening} sizes="100vw" isFirst position="50% 35%" class="settles h-[430px] w-full md:h-[clamp(420px,52vw,800px)]" />
		</div>
	{/if}
	{#if photos.length > 0}
		<div class="mx-auto w-full max-w-[1400px] px-[clamp(6px,3vw,48px)] pt-1.5">
			<PhotoFlow items={photos} key={({ src }) => src} height="clamp(215px, 28vw, 400px)" maxHeight="clamp(520px, 56vw, 820px)">
				{#snippet children(photo)}
					<Photo picture={photo} sizes="(min-width: 768px) {Math.round(38 * photo.width / photo.height)}vw, 100vw" class="h-full w-full" />
				{/snippet}
			</PhotoFlow>
		</div>
	{/if}
{/key}

<nav aria-label={m.other_projects()} class="page px-11 py-[clamp(72px,8vw,112px)] md:px-page">
	<h2 class="display mb-16 text-center">{m.other_projects()}</h2>
	<ul class="flex flex-wrap justify-center gap-x-14 gap-y-16">
		{#each data.others as other, index (`${other.category}/${other.slug}`)}
			<li class="w-full max-w-[300px]">
				<Card
					picture={other.cover} label={other.title} isArch={index === 1}
					href={localizeHref(`/portfolio/${other.category}/${other.slug}`)}
				/>
			</li>
		{/each}
	</ul>
</nav>
