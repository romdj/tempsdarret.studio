<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import ShootList from '$lib/studio/ShootList.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<h1 class="mb-8 text-3xl">{m.shoots()}</h1>
<p class="mb-8"><a href={localizeHref('/shoots/new')} class="btn btn-primary">{m.new_shoot()}</a></p>
{#if data.shoots.length === 0}<p>{m.no_shoots()}</p>{/if}
<ShootList shoots={data.shoots} />
