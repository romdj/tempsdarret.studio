<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
</script>

<svelte:head>
	<title>{m.legal()} · Temps d’Arrêt</title>
</svelte:head>

<div class="mx-auto w-full max-w-[760px] space-y-12 px-page pb-24 pt-[clamp(24px,3vw,44px)]">
	<h1 class="display display-xl text-center">{m.legal()}</h1>
	<section class="space-y-3 border-t border-ink pt-6">
		<h2 class="label-caps">{m.legal_publisher()}</h2>
		<p>{m.signature()}</p>
		<p>{m.based_in()}</p>
		<p><a href={localizeHref('/contact')} class="underline underline-offset-4">{m.write_to_romain()}</a></p>
	</section>
	<section class="space-y-3 border-t border-ink pt-6">
		<h2 class="label-caps">{m.legal_images()}</h2>
		<p>{m.legal_images_text()}</p>
	</section>
	<section class="space-y-3 border-t border-ink pt-6">
		<h2 class="label-caps">{m.legal_data()}</h2>
		<p>{m.legal_data_contact()}</p>
		<p>{m.legal_data_cookies()}</p>
	</section>
</div>
