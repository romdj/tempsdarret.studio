<script lang="ts">
	import Band from '$lib/look/Band.svelte';
	import Photo from '$lib/look/Photo.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { picture } from '$lib/pictures';
</script>

<svelte:head>
	<title>{m.about()} · Temps d’Arrêt</title>
</svelte:head>

<section class="overflow-hidden bg-beige">
	<div class="page grid items-end gap-x-[clamp(48px,9vw,140px)] gap-y-11 pb-16 pt-[clamp(56px,6vw,88px)] md:grid-cols-2 md:pb-0">
		<div class="relative mx-auto w-full max-w-[500px]">
			<span class="hairline -right-[70px] -top-[200px] bottom-0 hidden w-px lg:block"></span>
			<span class="hairline -right-[70px] top-[48%] hidden h-px w-[70px] lg:block"></span>
			<Photo picture={picture('romain')} sizes="(min-width: 768px) 500px, 90vw" isFirst position="50% 24%" class="arch aspect-[.82] w-full" />
		</div>
		<div class="flex flex-col gap-6 self-center text-center md:pb-16 md:text-left">
			<h1 class="display">{m.about_title()}</h1>
			<p class="italic">{m.romain_moments()}</p>
			<p class="italic">{m.romain_goal()}</p>
			<p class="italic">{m.romain_way()}</p>
		</div>
	</div>
</section>

<Band
	picture={picture('kaya-103')} script={m.band_script()} label={m.see_portfolio()}
	href={localizeHref('/portfolio')} position="60% 30%"
/>
