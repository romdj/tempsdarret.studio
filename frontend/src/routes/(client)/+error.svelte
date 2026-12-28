<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages';
</script>

{#if page.status === 404}
	<p>{m.gallery_not_found()}</p>
{:else}
	<p class="mb-4">{m.error_unavailable()}</p>
	<button class="btn" onclick={async () => invalidateAll()}>{m.retry()}</button>
{/if}
