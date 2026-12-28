<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { isOpen, type Gallery, type Shoot } from '$lib/api';
	import { formatDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { deliverShoot, updateShoot, type Email, type Invitation, type ShootDetails, type StoredFile } from './api';
	import ClientAccess from './ClientAccess.svelte';
	import DeleteShoot from './DeleteShoot.svelte';
	import EmailList from './EmailList.svelte';
	import Images from './Images.svelte';
	import ShootForm from './ShootForm.svelte';
	import { Uploader } from './uploader.svelte';

	interface Props {
		shoot: Shoot;
		gallery: Gallery;
		files: StoredFile[];
		people: Invitation[];
		emails: Email[];
		tab: string;
	}
	let { shoot, gallery, files, people, emails, tab }: Props = $props();

	const tabs = { images: m.tab_images, access: m.tab_access, activity: m.tab_activity };

	// The page makes a new component for another shoot
	// svelte-ignore state_referenced_locally
	const uploader = new Uploader(shoot.id);
	// svelte-ignore state_referenced_locally
	let preparing = $state(files.filter(({ processingStatus }) =>
		processingStatus === 'pending' || processingStatus === 'processing').length);
	let isDelivering = $state(false);
	let message = $state('');

	const isBusy = $derived(uploader.isActive || preparing > 0);

	const deliver = async (): Promise<void> => {
		const question = m.deliver_confirm({ title: shoot.title, count: gallery.photos.length, email: shoot.clientEmail ?? '' });
		if (!confirm(question)) {
			return;
		}
		isDelivering = true;
		message = '';
		try {
			await deliverShoot(shoot.id);
		} catch {
			message = m.action_failed();
		}
		await invalidateAll();
		isDelivering = false;
	};
	const save = async ({ clientEmail: _fixed, ...details }: ShootDetails & { clientEmail: string }): Promise<void> => {
		message = '';
		await updateShoot(shoot.id, details);
		await invalidateAll();
		message = m.saved();
	};
</script>

<h1 class="text-3xl">{shoot.title}</h1>
<p>
	{shoot.clientEmail}{#if shoot.scheduledDate}, {formatDay(shoot.scheduledDate)}{/if}{#if shoot.location}, {shoot.location}{/if}
</p>
<details class="my-4">
	<summary>{m.edit_details()}</summary>
	<ShootForm {shoot} submitLabel={m.save()} onsave={save} />
</details>
{#if message}<p role="status">{message}</p>{/if}

<div class="my-6 space-y-2">
	{#if isOpen(shoot)}
		<p>{m.delivered_hint()}</p>
	{:else}
		<button class="btn btn-primary" disabled={isBusy || isDelivering || gallery.photos.length === 0} onclick={deliver}>
			{m.deliver()}
		</button>
		{#if isBusy}
			<p>{m.deliver_busy()}</p>
		{:else if gallery.photos.length === 0}
			<p>{m.deliver_empty()}</p>
		{:else if uploader.failed.length > 0}
			<p>{m.deliver_unsent()}</p>
		{/if}
	{/if}
	{#if gallery.photos.length > 0}
		<p><a href={localizeHref(`/galleries/${shoot.id}`)} class="link">{m.open_gallery()}</a></p>
	{/if}
</div>

<nav class="mb-6 flex gap-4">
	{#each Object.entries(tabs) as [name, label] (name)}
		<a href="?tab={name}" aria-current={tab === name ? 'page' : undefined} class:font-semibold={tab === name}>{label()}</a>
	{/each}
</nav>
<!-- Hidden and not removed, so uploads go on while looking at another tab -->
<section hidden={tab !== 'images'}>
	<Images shootId={shoot.id} {gallery} {files} {uploader} bind:preparing />
</section>
{#if tab === 'access'}
	<ClientAccess {shoot} {people} />
{:else if tab === 'activity'}
	{#if emails.length === 0}<p>{m.no_emails()}</p>{/if}
	<EmailList {emails} />
{/if}

<DeleteShoot {shoot} imageCount={gallery.photos.length} isBlocked={uploader.isActive} />
