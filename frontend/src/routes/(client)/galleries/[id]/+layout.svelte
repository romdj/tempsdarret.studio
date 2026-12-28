<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '$lib/paraglide/messages';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

{#if data.waitingFor}
	<h1 class="mb-4 text-3xl">{data.waitingFor.title}</h1>
	<p>{m.gallery_waiting()}</p>
{:else}
	{@render children()}
{/if}
