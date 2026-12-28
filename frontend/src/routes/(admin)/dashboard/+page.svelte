<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import EmailList from '$lib/studio/EmailList.svelte';
	import ShootList from '$lib/studio/ShootList.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<h1 class="display mb-8">{m.dashboard()}</h1>
<p class="mb-8"><a href={localizeHref('/shoots/new')} class="btn btn-primary">{m.new_shoot()}</a></p>

{#if data.failedEmails.length > 0}
	<section class="mb-8">
		<h2 class="label-caps mb-4">{m.undelivered_emails()}</h2>
		<EmailList emails={data.failedEmails} />
	</section>
{/if}
<section>
	<h2 class="label-caps mb-4">{m.to_deliver({ count: data.waiting.length })}</h2>
	{#if data.waiting.length === 0}<p>{m.nothing_to_deliver()}</p>{/if}
	<ShootList shoots={data.waiting} />
</section>
