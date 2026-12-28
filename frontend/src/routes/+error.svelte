<script lang="ts">
	import ErrorNotice from '$lib/look/ErrorNotice.svelte';
	import SiteFooter from '$lib/look/SiteFooter.svelte';
	import SiteHeader from '$lib/look/SiteHeader.svelte';
</script>

<!-- For an address that belongs to no part of the site -->
<div class="flex min-h-screen flex-col">
	<SiteHeader />
	<main class="flex flex-1 flex-col">
		<ErrorNotice />
	</main>
	<SiteFooter />
</div>
