<script lang="ts">
	import { page } from '$app/state';
	import Photo from '$lib/look/Photo.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { picture } from '$lib/pictures';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const filters = $derived([{ slug: '', name: m.category_all(), count: data.total }, ...data.categories]);
	const current = $derived(page.params['category'] ?? '');
</script>

<svelte:head>
	<title>{data.title ?? m.portfolio()} · Temps d’Arrêt</title>
</svelte:head>

<section class="overflow-hidden bg-lake">
	<div class="page grid items-end gap-x-[clamp(48px,10vw,150px)] pb-14 pt-[clamp(48px,5vw,72px)] md:grid-cols-2 md:pb-0">
		<div class="self-center md:pb-14">
			<h1 class="display display-xl mb-6 text-center">{m.portfolio()}</h1>
			<nav aria-label={m.categories()}>
				<ul class="space-y-2.5">
					{#each filters as { slug, name, count } (slug)}
						<li>
							<a
								href={localizeHref(slug ? `/portfolio/${slug}` : '/portfolio')} data-sveltekit-noscroll
								aria-current={slug === current ? 'page' : undefined}
								class="flex min-h-12 items-baseline justify-between gap-3.5 border border-ink px-[18px] py-[11px] transition-colors
									{slug === current ? 'bg-ink text-white' : 'hover:bg-cream'}"
							>
								<span class="label-caps">{name}</span>
								<span class="text-lg italic leading-tight">{m.project_count({ count })}</span>
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		</div>
		<div class="relative mx-auto hidden w-full max-w-[460px] md:block">
			<span class="hairline -left-[75px] -top-[100px] bottom-0 w-px"></span>
			<span class="hairline -left-[75px] top-[52%] h-px w-[75px]"></span>
			<Photo picture={picture('fenetre')} sizes="460px" isFirst position="50% 65%" class="arch aspect-[.8] w-full" />
			<span class="script-on-photo absolute inset-x-0 bottom-8 text-center text-[64px]">{m.portfolio_script()}</span>
		</div>
	</div>
</section>

<section aria-label={m.projects()}>
	<ul class="page grid grid-cols-2 gap-x-1.5 gap-y-8 px-3 pb-[clamp(72px,8vw,112px)] pt-[clamp(28px,5vw,72px)] md:grid-cols-3 md:px-page lg:grid-cols-4">
		{#each data.stories as story (`${story.category}/${story.slug}`)}
			<li>
				<a href={localizeHref(`/portfolio/${story.category}/${story.slug}`)} class="block">
					<span class="zooms">
						<Photo picture={story.cover} sizes="(min-width: 1024px) 270px, (min-width: 768px) 33vw, 50vw" class="aspect-[.68] w-full" />
					</span>
					<h2 class="display mt-3 px-1 !text-[clamp(17px,1.5vw,20px)] !tracking-[.04em]">{story.title}</h2>
					<p class="mt-1 px-1 text-lg italic leading-snug">{m.photo_count({ count: story.photoCount })}</p>
				</a>
			</li>
		{/each}
	</ul>
</section>
