<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages';
</script>

<div class="flex flex-1 flex-col items-center justify-center gap-6 bg-lake px-page py-24 text-center">
	{#if page.status === 404}
		<p class="max-w-[560px] italic">{m.gallery_not_found()}</p>
	{:else}
		<p class="max-w-[560px] italic">{m.error_unavailable()}</p>
		<button class="btn" onclick={async () => invalidateAll()}>{m.retry()}</button>
	{/if}
</div>
