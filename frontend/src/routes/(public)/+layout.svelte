<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import ContactInvite from '$lib/look/ContactInvite.svelte';
	import SiteFooter from '$lib/look/SiteFooter.svelte';
	import SiteHeader from '$lib/look/SiteHeader.svelte';

	let { children }: { children: Snippet } = $props();

	const withoutInvite = ['/(public)/contact', '/(public)/login', '/(public)/legal'];
</script>

<div class="flex min-h-screen flex-col overflow-x-clip">
	<SiteHeader />
	<main class="flex flex-1 flex-col">
		{@render children()}
	</main>
	{#if page.status === 200 && !withoutInvite.includes(page.route.id ?? '')}<ContactInvite />{/if}
	<SiteFooter />
</div>
