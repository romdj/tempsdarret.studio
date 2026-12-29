<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import StoryEditor from '$lib/studio/StoryEditor.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<h1 class="display mb-2">{m.new_story()}</h1>
<p class="mb-8 italic">{data.gallery.shoot.title}</p>
<StoryEditor
	images={data.gallery.photos} shootId={data.gallery.shoot.id} photographerId={data.session?.email ?? ''}
/>
