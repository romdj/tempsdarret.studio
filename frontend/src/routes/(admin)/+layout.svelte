<script lang="ts">
	import type { Snippet } from 'svelte';
	import LanguageSwitch from '$lib/components/LanguageSwitch.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';

	let { children }: { children: Snippet } = $props();
</script>

<svelte:head>
	<title>{m.studio()} · Temps d’Arrêt</title>
</svelte:head>

<header class="border-b border-base-300">
	<nav class="container mx-auto flex flex-wrap items-center gap-6 px-4 py-4">
		<a href={localizeHref('/dashboard')}>{m.dashboard()}</a>
		<a href={localizeHref('/shoots')}>{m.shoots()}</a>
		<a href={localizeHref('/')} class="mr-auto">{m.public_site()}</a>
		<LanguageSwitch />
		<form method="POST" action={localizeHref('/logout')}>
			<button>{m.sign_out()}</button>
		</form>
	</nav>
</header>
<main class="container mx-auto px-4 py-8">
	{@render children()}
</main>
