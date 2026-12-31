<script lang="ts">
	import { SERVICES } from '$lib/content/services';
	import Photo from '$lib/look/Photo.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { picture } from '$lib/pictures';

	const sections = [
		{ audience: 'you', title: m.for_you(), script: m.for_you_script(), photo: 'a-trois-portrait', position: '50% 100%' },
		{ audience: 'business', title: m.for_business(), script: m.for_business_script(), photo: 'cuisine', position: '42% 50%' }
	] as const;
</script>

<svelte:head>
	<title>{m.services()} · Temps d’Arrêt</title>
</svelte:head>

<div class="space-y-4 px-6 pb-[clamp(40px,4.4vw,64px)] pt-[clamp(24px,3vw,44px)] text-center">
	<h1 class="display display-xl">{m.services()}</h1>
	<p class="label-caps">{m.price()}</p>
	<p class="italic">{m.works_across()}</p>
</div>

{#each sections as { audience, title, script, photo, position }, index (audience)}
	{@const isFlipped = index % 2 === 1}
	<section id={audience} class="overflow-hidden {isFlipped ? 'bg-beige' : 'bg-lake'}">
		<div class="page grid items-center gap-x-[clamp(48px,9vw,124px)] gap-y-11 py-[clamp(64px,7vw,100px)] md:grid-cols-2">
			<div class="relative mx-auto w-full max-w-[470px]" class:md:order-1={isFlipped}>
				<span class="hairline -bottom-[200px] -top-[200px] hidden w-px lg:block {isFlipped ? '-left-[62px]' : '-right-[62px]'}"></span>
				<Photo
					picture={picture(photo)} sizes="(min-width: 768px) 700px, 130vw" {position} isFirst={index === 0}
					class="arch aspect-[.82] w-full"
				/>
				<span class="script-on-photo absolute inset-x-0 bottom-5 text-center text-[clamp(46px,5vw,66px)]">{script}</span>
			</div>
			<div class="text-center md:text-left">
				<h2 class="display mb-6">{title}</h2>
				<ul>
					{#each SERVICES.filter((service) => service.audience === audience) as service (service.slug)}
						<li class="border-t border-ink">
							<a href={localizeHref(`/services/${service.slug}`)} class="block py-[17px] transition-opacity hover:opacity-60">
								<h3 class="label-caps mb-1 !text-[15px]">{service.title()}</h3>
								<p class="text-xl italic leading-snug">{service.text()}</p>
								{#if service.hasPriceInList}<p class="text-xl leading-snug">{m.price()}</p>{/if}
							</a>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</section>
{/each}
