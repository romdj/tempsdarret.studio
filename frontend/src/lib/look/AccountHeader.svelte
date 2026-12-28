<script lang="ts">
	import { page } from '$app/state';
	import LanguageSwitch from '$lib/components/LanguageSwitch.svelte';
	import { m } from '$lib/paraglide/messages';
	import { deLocalizeHref, localizeHref } from '$lib/paraglide/runtime';
	import Logo from './Logo.svelte';

	/** The header of the pages behind sign-in. */
	let { links }: { links: { href: string; label: string }[] } = $props();

	const path = $derived(deLocalizeHref(page.url.pathname));
</script>

<header class="flex flex-wrap items-center justify-center gap-x-10 gap-y-2.5 bg-cream px-page py-[22px] md:justify-between">
	<Logo size={48} />
	<nav class="flex flex-wrap items-center justify-center gap-x-[26px]">
		{#each links as { href, label } (href)}
			<a href={localizeHref(href)} class="link-caps !text-[13px]" aria-current={path === href ? 'page' : undefined}>{label}</a>
		{/each}
		<form method="POST" action={localizeHref('/logout')}>
			<button class="link-caps !text-[13px]">{m.sign_out()}</button>
		</form>
		<LanguageSwitch />
	</nav>
</header>
