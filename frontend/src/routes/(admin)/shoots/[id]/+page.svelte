<script lang="ts">
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages';
	import Shoot from '$lib/studio/Shoot.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>{data.shoot.title} · {m.studio()}</title>
</svelte:head>

<!-- Another shoot starts afresh, with its own uploads -->
{#key page.params['id']}
	<Shoot {...data} tab={page.url.searchParams.get('tab') ?? 'images'} />
{/key}
