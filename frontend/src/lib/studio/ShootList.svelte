<script lang="ts">
	import { isOpen, type Shoot } from '$lib/api';
	import { formatDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';

	let { shoots }: { shoots: Shoot[] } = $props();
</script>

<ul class="space-y-4">
	{#each shoots as shoot (shoot.id)}
		<li>
			<a href={localizeHref(`/shoots/${shoot.id}`)} class="link text-xl">{shoot.title}</a>
			<p>
				{shoot.clientEmail}{#if shoot.scheduledDate}, {formatDay(shoot.scheduledDate)}{/if}.
				{isOpen(shoot) ? m.delivered() : m.in_preparation()}
			</p>
		</li>
	{/each}
</ul>
