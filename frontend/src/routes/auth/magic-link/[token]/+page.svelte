<script lang="ts">
	import Logo from '$lib/look/Logo.svelte';
	import Photo from '$lib/look/Photo.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { picture } from '$lib/pictures';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	const refusals = {
		EXPIRED: m.link_expired,
		USED: m.link_used,
		REPLACED: m.link_replaced,
		INVALID: m.link_invalid,
		UNAVAILABLE: m.error_unavailable
	};
</script>

<svelte:head>
	<title>{m.link_title()} · Temps d’Arrêt</title>
	<meta name="robots" content="noindex" />
	<meta name="referrer" content="same-origin" />
</svelte:head>

<main class="flex min-h-screen overflow-hidden bg-lake">
	<div class="page grid items-center gap-x-[clamp(48px,9vw,140px)] gap-y-11 pt-11 md:grid-cols-2 md:pt-[90px]">
		<div class="flex flex-col items-center gap-6 text-center md:order-1 md:pb-[90px]">
			<div class="pb-4"><Logo size={54} /></div>
			<h1 class="display">{m.link_title()}</h1>
			{#if form}
				<p role="alert" class="italic">{refusals[form.refusal]()}</p>
			{/if}
			{#if form && form.refusal !== 'UNAVAILABLE'}
				<a href={localizeHref('/login')} class="btn btn-primary !px-[34px] !py-[17px]">{m.link_ask_new()}</a>
			{:else}
				<form method="POST">
					<button class="btn btn-primary !px-[34px] !py-[17px]">{form ? m.retry() : m.link_open()}</button>
				</form>
				<p class="text-lg">{m.link_no_password()}</p>
			{/if}
		</div>
		<div class="relative mx-auto w-full max-w-[290px] self-end md:max-w-[500px]">
			<span class="hairline -right-[70px] -top-[300px] bottom-0 hidden w-px lg:block"></span>
			<Photo picture={picture('kaya-125')} sizes="(min-width: 768px) 500px, 290px" isFirst position="50% 45%" class="arch aspect-[.74] w-full" />
		</div>
	</div>
</main>
