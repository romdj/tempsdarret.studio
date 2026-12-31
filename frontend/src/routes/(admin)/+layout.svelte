<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import AccountHeader from '$lib/look/AccountHeader.svelte';
	import { m } from '$lib/paraglide/messages';

	let { children }: { children: Snippet } = $props();

	const links = [
		{ href: '/dashboard', label: m.dashboard() },
		{ href: '/shoots', label: m.shoots() },
		{ href: '/clients', label: m.clients() },
		{ href: '/portfolio-editor', label: m.portfolio() },
		{ href: '/', label: m.public_site() }
	];
</script>

<svelte:head>
	<!-- Here for all pages: a title set by one page would stay after leaving it -->
	<title>{page.data['shoot'] ? `${page.data['shoot'].title} · ` : ''}{m.studio()} · Temps d’Arrêt</title>
</svelte:head>

<AccountHeader {links} />
<main class="page pb-24 pt-8 text-[19px]">
	{@render children()}
</main>
