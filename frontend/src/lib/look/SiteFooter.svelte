<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import Logo from './Logo.svelte';

	const columns = [
		[['/portfolio', m.portfolio], ['/services', m.services], ['/about', m.about]],
		[['/contact', m.contact], ['/login', m.client_area], ['/legal', m.legal]]
	] as const;
</script>

{#snippet column(links: typeof columns[number])}
	<ul class="flex flex-col items-center">
		{#each links as [href, label] (href)}
			<li><a href={localizeHref(href)} class="link-caps !text-[13px]">{label()}</a></li>
		{/each}
	</ul>
{/snippet}

<footer class="grid grid-cols-2 items-center gap-x-6 gap-y-9 bg-cream px-page pb-10 pt-[clamp(44px,5vw,72px)] md:grid-cols-[1fr_2fr_1fr]">
	<div class="col-span-2 flex flex-col items-center gap-3 text-center md:order-1 md:col-span-1">
		<Logo size={68} />
		<p class="text-[19px] italic">{m.signature()}</p>
	</div>
	{@render column(columns[0])}
	<div class="md:order-2">{@render column(columns[1])}</div>
</footer>
