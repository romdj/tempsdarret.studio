<script lang="ts">
	import type { Snippet } from 'svelte';
	import AccountHeader from '$lib/look/AccountHeader.svelte';
	import { m } from '$lib/paraglide/messages';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	const home = $derived(data.session?.role === 'photographer'
		? { href: '/dashboard', label: m.studio() }
		: { href: '/galleries', label: m.my_galleries() });
</script>

<div class="flex min-h-screen flex-col">
	<AccountHeader links={[home, { href: '/devices', label: m.my_devices() }]} />
	<main class="flex flex-1 flex-col">
		{@render children()}
	</main>
</div>
