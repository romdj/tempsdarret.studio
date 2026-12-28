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

<h1 class="mb-8 text-3xl">{m.my_galleries()}</h1>
{#if data.shoots.length === 0}
	<p>{m.no_galleries()}</p>
{:else}
	<ul class="space-y-6">
		{#each data.shoots as shoot (shoot.id)}
			<li>
				{#if isOpen(shoot)}
					<a href={localizeHref(`/galleries/${shoot.id}`)} class="link text-xl">{shoot.title}</a>
				{:else}
					<span class="text-xl">{shoot.title}</span>
				{/if}
				{#if shoot.scheduledDate}<p>{formatDay(shoot.scheduledDate)}</p>{/if}
				{#if !isOpen(shoot)}<p>{m.in_preparation()}</p>{/if}
			</li>
		{/each}
	</ul>
{/if}
