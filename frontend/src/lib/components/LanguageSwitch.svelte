<script lang="ts">
	import { page } from '$app/state';
	import { getLocale, locales, localizeHref, setLocale, type Locale } from '$lib/paraglide/runtime';

	const choose = (event: MouseEvent, locale: Locale): void => {
		event.preventDefault();
		// Remembers the choice, then loads the same page in that language
		setLocale(locale);
	};
</script>

<span class="label-caps flex gap-3">
	{#each locales as locale (locale)}
		<a
			href={localizeHref(page.url.pathname + page.url.search, { locale })}
			hreflang={locale}
			lang={locale}
			aria-current={locale === getLocale() ? 'true' : undefined}
			class="py-3 underline-offset-8 hover:underline" class:underline={locale === getLocale()}
			onclick={(event) => choose(event, locale)}>{locale.toUpperCase()}</a>
	{/each}
</span>
