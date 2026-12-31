<script lang="ts">
	import { CATEGORIES } from '$lib/content/projects';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<h1 class="display mb-8">{m.portfolio()}</h1>

{#if data.shoots.length > 0}
	<!-- A plain form: the choice becomes part of the next page's address -->
	<form action={localizeHref('/portfolio-editor/new')} class="mb-10 flex max-w-2xl flex-wrap items-end gap-3">
		<label class="field min-w-64 flex-1">
			<span>{m.story_shoot()}</span>
			<select name="shoot" required class="select">
				<option value="">{m.story_shoot_choose()}</option>
				{#each data.shoots as shoot (shoot.id)}<option value={shoot.id}>{shoot.title}</option>{/each}
			</select>
		</label>
		<button class="btn btn-primary">{m.new_story()}</button>
	</form>
{:else}
	<p class="mb-10">{m.no_shoots()}</p>
{/if}

<h2 class="label-caps mb-4">{m.stories()}</h2>
{#if data.stories.length === 0}
	<p>{m.no_stories()}</p>
{:else}
	<ul class="border-b border-ink">
		{#each data.stories as story (story.id)}
			<li class="border-t border-ink py-4">
				<a href={localizeHref(`/portfolio-editor/${story.id}`)} class="display !text-xl underline-offset-8 hover:underline">{story.title}</a>
				<p class="mt-1 italic">
					{#if story.category}{CATEGORIES[story.category]()}.{/if}
					{story.isPublished ? m.story_published() : m.story_draft()}
				</p>
			</li>
		{/each}
	</ul>
{/if}
