<script lang="ts">
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
</script>

<div class="flex flex-1 flex-col items-center justify-center gap-8 bg-lake px-page py-28 text-center">
	<h1 class="display">{page.status === 404 ? m.page_not_found() : m.error_unavailable()}</h1>
	<a href={localizeHref('/')} class="btn">{m.back_home()}</a>
</div>
