<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import StoryEditor from '$lib/studio/StoryEditor.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<p class="mb-2"><a href={localizeHref('/portfolio-editor')} class="link-caps">{m.portfolio()}</a></p>
<h1 class="display mb-8">{data.story.title}</h1>
{#key data.story.id}
	<StoryEditor
		images={data.images} shootId={data.story.shootId ?? ''} story={data.story} chosen={data.photos}
		photographerId={data.session?.email ?? ''}
	/>
{/key}
