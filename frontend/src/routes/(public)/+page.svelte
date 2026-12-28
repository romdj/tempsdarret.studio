<script lang="ts">
	import Band from '$lib/look/Band.svelte';
	import Card from '$lib/look/Card.svelte';
	import Duo from '$lib/look/Duo.svelte';
	import Photo from '$lib/look/Photo.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { picture } from '$lib/pictures';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const subjects = [
		{ label: m.category_weddings(), href: '/services/weddings', photo: 'boules', position: '50% 30%' },
		{ label: m.category_families(), href: '/portfolio/families', photo: 'a-trois', position: '45% 50%' },
		{ label: m.category_portraits(), href: '/portfolio/portraits', photo: 'fond-gris', position: '50% 60%' },
		{ label: m.category_business(), href: '/portfolio/business', photo: 'cuisine', position: '42% 50%' }
	] as const;
</script>

<svelte:head>
	<title>Temps d’Arrêt · {m.home_title()}</title>
	<meta name="description" content={m.site_description()} />
</svelte:head>

<section class="relative overflow-hidden bg-[#10150c] text-center text-white">
	<Photo
		picture={picture('parc')} sizes="100vw" isFirst
		class="settles h-[660px] w-full !object-[62%_50%] md:h-[clamp(520px,50vw,760px)] md:!object-[50%_43%]"
	/>
	<div
		class="absolute inset-0 bg-gradient-to-t from-[rgb(12_14_9/.82)] via-[rgb(12_14_9/.5)_28%] to-transparent to-50%
			md:bg-gradient-to-r md:from-[rgb(12_14_9/.5)] md:via-[rgb(12_14_9/.3)_40%] md:to-60%"
	></div>
	<div class="absolute inset-0 flex flex-col items-center px-6 pb-9 pt-9 md:right-auto md:w-[45%] md:justify-center md:py-0 md:pl-page">
		<h1 class="display max-w-[11em] !text-[clamp(34px,3.8vw,56px)]">{m.home_title()}</h1>
		<p class="script-on-photo mb-4 mt-auto whitespace-nowrap text-[clamp(45px,3.8vw,58px)] md:my-6 md:text-[clamp(34px,3.8vw,58px)]">
			{m.home_script()}
		</p>
		<p class="label-caps mb-5">Romain Lussier</p>
		<a href={localizeHref('/contact')} class="btn border-2">{m.write_to_romain()}</a>
	</div>
</section>

<section class="overflow-hidden bg-[linear-gradient(theme(colors.lake)_calc(100%-100px),theme(colors.sand)_calc(100%-100px))]">
	<div class="page grid items-start gap-x-[clamp(40px,6vw,96px)] gap-y-14 pb-32 pt-[clamp(56px,6vw,88px)] md:grid-cols-2 md:pb-11">
		<Duo first={picture('fenetre')} second={picture('fond-gris')} script={m.beauty_script()} positions={['50% 62%', '50% 70%']} />
		<div class="flex flex-col items-center gap-6 text-center md:items-start md:text-left">
			<h2 class="display">{m.beauty_title()}</h2>
			<p class="italic">{m.romain_moments()}</p>
			<p class="italic">{m.romain_goal()}</p>
			<a href={localizeHref('/portfolio')} class="btn mt-1.5">{m.see_portfolio()}</a>
			<a href={localizeHref('/services')} class="btn -mt-3">{m.see_services()}</a>
		</div>
	</div>
</section>

<section aria-label={m.what_i_photograph()} class="bg-sand">
	<ul class="page grid justify-items-center gap-x-[clamp(28px,4vw,56px)] gap-y-16 px-11 pb-[clamp(72px,8vw,112px)] pt-[clamp(64px,6.5vw,96px)] sm:grid-cols-2 md:px-page lg:grid-cols-4">
		{#each subjects as { label, href, photo, position } (href)}
			<li class="flex w-full justify-center"><Card picture={picture(photo)} {label} href={localizeHref(href)} {position} /></li>
		{/each}
	</ul>
</section>

<Band
	picture={picture('kaya-103')} script={m.band_script()} label={m.project_kaya()}
	href={localizeHref('/portfolio/business/bar-kaya')} position="60% 30%"
/>

<section class="overflow-hidden bg-beige md:bg-[linear-gradient(theme(colors.beige)_calc(100%-56px),theme(colors.cream)_calc(100%-56px))]">
	<div class="page grid items-center gap-x-[clamp(48px,9vw,140px)] gap-y-11 py-16 md:grid-cols-2 md:pb-0 md:pt-[clamp(64px,6vw,88px)]">
		<div class="relative mx-auto w-full max-w-[500px] md:order-1">
			<span class="hairline -left-[70px] -top-[200px] bottom-0 hidden w-px lg:block"></span>
			<span class="hairline -left-[70px] top-[52%] hidden h-px w-[70px] lg:block"></span>
			<Photo picture={picture('romain')} sizes="(min-width: 768px) 500px, 90vw" position="50% 24%" class="arch aspect-[.82] w-full" />
		</div>
		<div class="flex flex-col items-center gap-6 text-center md:items-start md:text-left">
			<h2 class="display">{m.about_teaser()}</h2>
			<p class="italic">{m.romain_way()}</p>
			<a href={localizeHref('/about')} class="btn">{m.about()}</a>
		</div>
	</div>
</section>

<section class="mt-[clamp(48px,6vw,88px)] bg-[linear-gradient(theme(colors.lake)_340px,theme(colors.ink)_340px,theme(colors.ink)_341px,theme(colors.cream)_341px)]">
	<div class="page px-9 pb-[clamp(80px,8vw,112px)] pt-[clamp(64px,6vw,88px)] md:px-page">
		<h2 class="display mb-10 text-center">{m.latest_projects()}</h2>
		<ul class="grid justify-items-center gap-x-[clamp(24px,3.4vw,48px)] gap-y-12 md:grid-cols-3">
			{#each data.latest as story (`${story.category}/${story.slug}`)}
				<li class="w-full max-w-[360px]">
					<a href={localizeHref(`/portfolio/${story.category}/${story.slug}`)} class="flex flex-col items-center gap-3.5 text-center">
						<span class="zooms w-full border-[10px] border-cream bg-cream">
							<Photo picture={story.cover} sizes="(min-width: 768px) 340px, 80vw" class="aspect-[.88] w-full" />
						</span>
						<h3 class="display display-sm">{story.title}</h3>
						<span class="label-caps !text-[13px]">{m.photo_count({ count: story.photoCount })}</span>
					</a>
				</li>
			{/each}
		</ul>
	</div>
</section>
