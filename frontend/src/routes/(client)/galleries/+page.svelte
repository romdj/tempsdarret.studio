<script lang="ts">
	import { isOpen } from '$lib/api';
	import { formatDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>{m.my_galleries()} · Temps d’Arrêt</title>
</svelte:head>

<div class="flex-1 bg-lake px-page pb-28 pt-[clamp(44px,5vw,72px)]">
	<h1 class="display display-xl mb-12 text-center">{m.my_galleries()}</h1>
	{#if data.shoots.length === 0}
		<p class="text-center italic">{m.no_galleries()}</p>
	{:else}
		<ul class="mx-auto max-w-[760px] border-b border-ink">
			{#each data.shoots as shoot (shoot.id)}
				<li class="border-t border-ink py-6 text-center">
					{#if isOpen(shoot)}
						<a href={localizeHref(`/galleries/${shoot.id}`)} class="display display-sm underline-offset-8 hover:underline">{shoot.title}</a>
					{:else}
						<span class="display display-sm">{shoot.title}</span>
					{/if}
					{#if shoot.scheduledDate}<p class="mt-1 italic">{formatDay(shoot.scheduledDate)}</p>{/if}
					{#if !isOpen(shoot)}<p class="label-caps mt-2">{m.in_preparation()}</p>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
