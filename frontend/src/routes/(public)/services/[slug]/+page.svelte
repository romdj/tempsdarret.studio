<script lang="ts">
	import Band from '$lib/look/Band.svelte';
	import Duo from '$lib/look/Duo.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { picture } from '$lib/pictures';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const service = $derived(data.service);
	const intro = $derived((service.intro ?? service.text)());
	const isForYou = $derived(service.audience === 'you');
	const steps = [
		{ step: m.step_one(), title: m.step_write(), text: m.step_write_text() },
		{ step: m.step_two(), title: m.step_photograph(), text: `${m.step_photograph_text()} ${m.romain_goal()}` },
		{ step: m.step_three(), title: m.step_receive(), text: m.step_receive_text() }
	];
</script>

<svelte:head>
	<title>{service.title()} · Temps d’Arrêt</title>
	<meta name="description" content={intro} />
</svelte:head>

<section class="overflow-hidden bg-[linear-gradient(theme(colors.lake)_calc(100%-90px),theme(colors.cream)_calc(100%-90px))]">
	<div class="page grid items-center gap-x-[clamp(40px,6vw,96px)] gap-y-12 pb-28 pt-[clamp(56px,6vw,88px)] md:grid-cols-2 md:pb-10">
		{#key service}
			<Duo
				first={picture(service.photos[0])} second={picture(service.photos[1])} positions={['45% 50%', '60% 45%']}
				script={isForYou ? m.for_you_script() : m.for_business_script()}
			/>
		{/key}
		<div class="flex flex-col items-center gap-5 text-center md:items-start md:text-left">
			<a href={localizeHref(`/services#${service.audience}`)} class="link-caps">{isForYou ? m.for_you() : m.for_business()}</a>
			<h1 class="display display-xl">{service.title()}</h1>
			<p class="italic">{intro}</p>
			<p class="label-caps">{m.price()}</p>
			<a href={localizeHref('/contact')} class="btn">{m.write_to_romain()}</a>
		</div>
	</div>
</section>

{#if service.isShoot}
	<section class="mx-auto w-full max-w-[1080px] px-page pb-[clamp(80px,8vw,120px)] pt-[clamp(56px,6vw,88px)]">
		<h2 class="display mb-14 text-center">{m.how_it_works()}</h2>
		<div class="relative">
			<span class="hairline bottom-0 left-0 top-0 w-px md:left-1/2"></span>
			<ol class="space-y-10 md:-space-y-10">
				{#each steps as { step, title, text }, index (step)}
					{@const isLeft = index % 2 === 0}
					<li class="relative pl-11 md:w-1/2 md:text-center {isLeft ? 'md:pl-0 md:pr-[110px]' : 'md:ml-auto md:pl-[110px]'}">
						<span class="hairline left-0 top-3.5 h-px w-7 md:top-1/2 md:w-20 {isLeft ? 'md:left-auto md:right-0' : ''}"></span>
						<p class="label-caps mb-2">{step}</p>
						<h3 class="display mb-2 !text-[clamp(25px,2.2vw,30px)]">{title}</h3>
						<p class="italic">{text}</p>
					</li>
				{/each}
			</ol>
		</div>
	</section>
{/if}

{#if isForYou}
	<Band
		picture={picture('fenetre')} script={m.portraits_band_script()} label={m.see_portraits()}
		href={localizeHref('/portfolio/portraits')} position="50% 45%"
	/>
{:else}
	<Band
		picture={picture('kaya-103')} script={m.band_script()} label={m.project_kaya()}
		href={localizeHref('/portfolio/business/bar-kaya')} position="60% 30%"
	/>
{/if}
