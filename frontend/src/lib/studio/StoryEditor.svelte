<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { photoUrl, type Photo } from '$lib/api';
	import { CATEGORIES, type Category } from '$lib/content/projects';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import {
		createStory, deleteStory, setPublished, setStoryPhotos, updateStory, type EditedStory, type StoryPhoto
	} from './stories';

	interface Props {
		/** The images of the shoot, to choose from. */
		images: Photo[];
		shootId: string;
		photographerId: string;
		/** Without one, the first save creates it. */
		story?: EditedStory;
		chosen?: StoryPhoto[];
	}
	let { images, shootId, photographerId, story, chosen = [] }: Props = $props();

	const categories = Object.entries(CATEGORIES) as [Category, () => string][];

	// The form starts from the story, then belongs to whoever is typing
	// svelte-ignore state_referenced_locally
	const start = { story, chosen };
	let id = $state(start.story?.id);
	let category = $state<Category | ''>(start.story?.category ?? '');
	// Not the title of the shoot: it often names the client, and the public address is made from this one
	let title = $state(start.story?.title ?? '');
	let description = $state(start.story?.description ?? '');
	let titleEn = $state(start.story?.en?.title ?? '');
	let descriptionEn = $state(start.story?.en?.description ?? '');
	let ids = $state(start.chosen.map(({ fileId }) => fileId));
	let coverId = $state(start.chosen.find(({ isCover }) => isCover)?.fileId);
	let isBusy = $state(false);
	let message = $state('');

	const byId = $derived(new Map(images.map((image) => [image.id, image])));
	const cover = $derived(coverId && ids.includes(coverId) ? coverId : ids[0]);
	const isPublished = $derived(story?.isPublished ?? false);

	const toggle = (image: string): void => {
		ids = ids.includes(image) ? ids.filter((other) => other !== image) : [...ids, image];
	};
	const move = (from: number, to: number): void => {
		const moved = [...ids];
		moved.splice(to, 0, ...moved.splice(from, 1));
		ids = moved;
	};

	const run = async (action: () => Promise<void>): Promise<void> => {
		isBusy = true;
		message = '';
		try {
			await action();
		} catch {
			message = m.action_failed();
		}
		isBusy = false;
	};
	const save = async (publish: boolean): Promise<void> => run(async () => {
		if (category === '') {
			return;
		}
		const texts = { title, description, en: { title: titleEn, description: descriptionEn } };
		const isNew = id === undefined;
		if (id === undefined) {
			// Kept, so trying again after a failure below does not create a second one
			id = await createStory(texts, category, shootId, photographerId);
		} else {
			await updateStory(id, texts, category, photographerId);
		}
		await setStoryPhotos(id, ids.map((fileId) => ({ fileId, isCover: fileId === cover })));
		if (publish) {
			await setPublished(id, true);
		}
		await (isNew || !story ? goto(localizeHref(`/portfolio-editor/${id}`), { replaceState: true }) : invalidateAll());
		message = m.saved();
	});
	const submit = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		const publish = (event.submitter as HTMLButtonElement | null)?.value === 'publish';
		if (!publish || confirm(m.story_publish_confirm({ count: ids.length }))) {
			await save(publish);
		}
	};
	const unpublish = async (): Promise<void> => run(async () => {
		if (id) {
			await setPublished(id, false);
			await invalidateAll();
		}
	});
	const remove = async (): Promise<void> => {
		if (id && confirm(m.story_delete_confirm({ title }))) {
			await run(async () => {
				await deleteStory(id ?? '');
				await goto(localizeHref('/portfolio-editor'), { replaceState: true });
			});
		}
	};
</script>

<form onsubmit={submit} class="space-y-10">
	<div class="grid max-w-4xl gap-x-8 gap-y-4 md:grid-cols-2">
		<label class="field md:col-span-2 md:max-w-md">
			<span>{m.story_category()}</span>
			<select required bind:value={category} class="select">
				<option value="" disabled></option>
				{#each categories as [name, label] (name)}<option value={name}>{label()}</option>{/each}
			</select>
		</label>
		<label class="field">
			<span>{m.story_title_fr()}</span>
			<input required maxlength="200" lang="fr" bind:value={title} class="input" />
		</label>
		<label class="field">
			<span>{m.story_title_en()}</span>
			<input maxlength="200" lang="en" bind:value={titleEn} class="input" />
		</label>
		<label class="field">
			<span>{m.story_text_fr()}</span>
			<textarea maxlength="1000" rows="5" lang="fr" bind:value={description} class="input"></textarea>
		</label>
		<label class="field">
			<span>{m.story_text_en()}</span>
			<textarea maxlength="1000" rows="5" lang="en" bind:value={descriptionEn} class="input"></textarea>
		</label>
		<p class="italic md:col-span-2">{m.story_english_hint()}</p>
	</div>

	<section>
		<h2 class="label-caps mb-2">{m.story_chosen({ count: ids.length })}</h2>
		<p class="mb-4">{images.length === 0 ? m.story_no_images() : m.story_choose_hint()}</p>
		<ol class="flex flex-wrap gap-4">
			{#each ids as fileId, index (fileId)}
				{@const image = byId.get(fileId)}
				{#if image}
					<li class="w-[176px]">
						<img src={photoUrl(fileId, 'thumb')} width={image.width} height={image.height} alt={image.filename} loading="lazy" class="h-[124px] w-full bg-sand object-contain" />
						<p class="mt-1 flex items-center justify-between gap-1">
							<button type="button" class="btn btn-xs" aria-label="{m.story_earlier()} {image.filename}" title={m.story_earlier()} disabled={index === 0} onclick={() => move(index, index - 1)}>←</button>
							{#if fileId === cover}
								<span class="label-caps !text-[11px]">{m.story_cover()}</span>
							{:else}
								<button type="button" class="btn btn-xs" aria-label="{m.story_make_cover()} {image.filename}" title={m.story_make_cover()} onclick={() => { coverId = fileId; }}>☆</button>
							{/if}
							<button type="button" class="btn btn-xs" aria-label="{m.story_later()} {image.filename}" title={m.story_later()} disabled={index === ids.length - 1} onclick={() => move(index, index + 1)}>→</button>
						</p>
					</li>
				{/if}
			{/each}
		</ol>
	</section>

	<ul class="grid grid-cols-3 items-center gap-3 border-t border-ink pt-6 md:grid-cols-5 lg:grid-cols-8">
		{#each images as image (image.id)}
			{@const place = ids.indexOf(image.id) + 1}
			<li>
				<button type="button" aria-pressed={place > 0} aria-label={image.filename} onclick={() => toggle(image.id)} class="relative block w-full">
					<img src={photoUrl(image.id, 'thumb')} width={image.width} height={image.height} alt="" loading="lazy" class="h-auto w-full {place > 0 ? 'outline outline-[3px] outline-offset-2 outline-ink' : ''}" />
					{#if place > 0}<span class="absolute left-1 top-1 bg-ink px-2 text-base text-cream">{place}</span>{/if}
				</button>
			</li>
		{/each}
	</ul>

	<div class="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-ink bg-cream py-4">
		{#if isPublished}
			<button class="btn btn-primary" disabled={isBusy || ids.length === 0}>{m.save()}</button>
			<button type="button" class="btn" disabled={isBusy} onclick={unpublish}>{m.story_unpublish()}</button>
			{#if story?.category && story.slug}
				<a href={localizeHref(`/portfolio/${story.category}/${story.slug}`)} class="link-caps underline">{m.story_view()}</a>
			{/if}
		{:else}
			<button class="btn btn-primary" value="publish" disabled={isBusy || ids.length === 0}>{m.story_publish()}</button>
			<button class="btn" value="draft" disabled={isBusy}>{m.story_save_draft()}</button>
		{/if}
		{#if id}<button type="button" class="btn btn-error ml-auto" disabled={isBusy} onclick={remove}>{m.story_delete()}</button>{/if}
		<p role="status">{message}</p>
	</div>
</form>
