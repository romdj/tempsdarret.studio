<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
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

<main class="mx-auto max-w-md px-4 py-24">
	<h1 class="mb-6 text-3xl">{m.link_title()}</h1>
	{#if form}
		<p role="alert" class="mb-6">{refusals[form.refusal]()}</p>
	{/if}
	{#if form && form.refusal !== 'UNAVAILABLE'}
		<a href={localizeHref('/login')} class="btn btn-primary">{m.link_ask_new()}</a>
	{:else}
		<form method="POST">
			<button class="btn btn-primary">{form ? m.retry() : m.link_open()}</button>
		</form>
	{/if}
</main>
