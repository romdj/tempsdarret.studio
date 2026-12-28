<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import LanguageSwitch from '$lib/components/LanguageSwitch.svelte';
	import { m } from '$lib/paraglide/messages';
	import { deLocalizeHref, localizeHref } from '$lib/paraglide/runtime';
	import Logo from './Logo.svelte';

	const links = [
		['/portfolio', m.portfolio],
		['/services', m.services],
		['/about', m.about],
		['/contact', m.contact]
	] as const;

	let isOpen = $state(false);
	afterNavigate(() => { isOpen = false; });

	const path = $derived(deLocalizeHref(page.url.pathname));
	const account = $derived.by(() => {
		const role = page.data['session']?.role;
		if (role === 'photographer') {
			return { href: '/dashboard', label: m.studio() };
		}
		return role ? { href: '/galleries', label: m.my_galleries() } : { href: '/login', label: m.client_area() };
	});
</script>

{#snippet menu()}
	{#each links as [href, label] (href)}
		<a
			href={localizeHref(href)} class="link-caps"
			aria-current={path === href ? 'page' : path.startsWith(`${href}/`) ? 'true' : undefined}
		>{label()}</a>
	{/each}
	<a href={localizeHref(account.href)} class="btn">{account.label}</a>
	<LanguageSwitch />
{/snippet}

<header class="relative bg-cream">
	<div class="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 px-page py-[26px] lg:justify-between">
		<Logo />
		<nav aria-label={m.main_menu()} class="hidden items-center gap-[clamp(20px,2.6vw,40px)] lg:flex">
			{@render menu()}
		</nav>
	</div>
	<details bind:open={isOpen} class="absolute inset-x-0 top-0 z-10 lg:hidden">
		<summary aria-label={m.menu()} class="ml-3.5 mt-[26px] grid h-12 w-12 list-none place-items-center [&::-webkit-details-marker]:hidden">
			<svg aria-hidden="true" width="26" height="18" viewBox="0 0 26 18" stroke="currentColor" stroke-width="1.4">
				<path d="M0 2h26M0 9h26M0 16h26" />
			</svg>
		</summary>
		<nav aria-label={m.main_menu()} class="mt-[70px] flex flex-col items-center gap-1 bg-sand px-6 pb-7 pt-4">
			{@render menu()}
		</nav>
	</details>
</header>
