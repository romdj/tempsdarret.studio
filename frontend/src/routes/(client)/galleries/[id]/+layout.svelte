<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '$lib/paraglide/messages';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

{#if data.waitingFor}
	<div class="flex flex-1 flex-col items-center justify-center gap-6 bg-lake px-page py-24 text-center">
		<h1 class="display display-xl">{data.waitingFor.title}</h1>
		<p class="max-w-[560px] italic">{m.gallery_waiting()}</p>
	</div>
{:else}
	{@render children()}
{/if}
