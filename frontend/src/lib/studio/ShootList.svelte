<script lang="ts">
	import { isOpen, type Shoot } from '$lib/api';
	import { formatDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';

	let { shoots }: { shoots: Shoot[] } = $props();
</script>

<ul class="border-b border-ink">
	{#each shoots as shoot (shoot.id)}
		<li class="border-t border-ink py-4">
			<a href={localizeHref(`/shoots/${shoot.id}`)} class="display !text-xl underline-offset-8 hover:underline">{shoot.title}</a>
			<p class="mt-1 italic">
				{shoot.clientEmail}{#if shoot.scheduledDate}, {formatDay(shoot.scheduledDate)}{/if}.
				{isOpen(shoot) ? m.delivered() : m.in_preparation()}
			</p>
		</li>
	{/each}
</ul>
