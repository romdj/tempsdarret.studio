<script lang="ts">
	import { page } from '$app/state';
	import Shoot from '$lib/studio/Shoot.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<!-- Another shoot starts afresh, with its own uploads -->
{#key page.params['id']}
	<Shoot {...data} tab={page.url.searchParams.get('tab') ?? 'images'} />
{/key}
