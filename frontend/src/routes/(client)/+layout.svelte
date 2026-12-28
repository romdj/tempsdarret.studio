<script lang="ts">
	import type { Snippet } from 'svelte';
	import LanguageSwitch from '$lib/components/LanguageSwitch.svelte';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	const isPhotographer = $derived(data.session?.role === 'photographer');
</script>

<header class="border-b border-base-300">
	<nav class="container mx-auto flex flex-wrap items-center gap-6 px-4 py-4">
		<a href={localizeHref('/')}>Temps d’Arrêt</a>
		<a href={localizeHref(isPhotographer ? '/dashboard' : '/galleries')} class="mr-auto">
			{isPhotographer ? m.studio() : m.my_galleries()}
		</a>
		<LanguageSwitch />
		<form method="POST" action={localizeHref('/logout')}>
			<button>{m.sign_out()}</button>
		</form>
	</nav>
</header>
<main class="container mx-auto px-4 py-8">
	{@render children()}
</main>
