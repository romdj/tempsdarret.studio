<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
</script>

<section class="flex flex-col items-center gap-6 bg-sand px-page pb-[clamp(84px,8.5vw,124px)] pt-[clamp(72px,7.5vw,108px)] text-center">
	<h2 class="display">{m.contact_question()}</h2>
	<p class="max-w-[520px] text-balance italic">{m.contact_promise()}</p>
	<a href={localizeHref('/contact')} class="btn">{m.write_to_romain()}</a>
</section>
<div class="relative -mt-[30px] flex justify-center">
	<span class="script whitespace-nowrap bg-lake px-[clamp(26px,4vw,56px)] pb-1 pt-0.5 text-[clamp(32px,3.4vw,44px)]">tempsdarret.studio</span>
</div>
