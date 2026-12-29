<script lang="ts">
	import { isOpen } from '$lib/api';
	import { formatDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { findClients } from '$lib/studio/clients';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let words = $state('');
	const found = $derived(findClients(data.clients, words));
</script>

<h1 class="display mb-8">{m.clients()}</h1>
{#if data.clients.length === 0}
	<p>{m.no_clients()}</p>
{:else}
	<label class="field mb-8 max-w-md">
		<span>{m.find_client()}</span>
		<input type="search" bind:value={words} class="input" />
	</label>
	{#if found.length === 0}<p>{m.no_match()}</p>{/if}
	<ul class="border-b border-ink">
		{#each found as { email, shoots } (email)}
			<li class="border-t border-ink py-4">
				<h2 class="break-all text-xl">{email}</h2>
				<ul class="mt-1">
					{#each shoots as shoot (shoot.id)}
						<li>
							<a href={localizeHref(`/shoots/${shoot.id}?tab=access`)} class="underline underline-offset-4">{shoot.title}</a>{#if shoot.scheduledDate}<span class="italic">, {formatDay(shoot.scheduledDate)}</span>{/if}.
							{isOpen(shoot) ? m.delivered() : m.in_preparation()}
						</li>
					{/each}
				</ul>
			</li>
		{/each}
	</ul>
{/if}
