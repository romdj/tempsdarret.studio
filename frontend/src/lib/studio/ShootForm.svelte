<script lang="ts">
	import { ApiError, type Shoot } from '$lib/api';
	import { m } from '$lib/paraglide/messages';
	import type { ShootDetails } from './api';

	interface Props {
		/** The shoot to change. Without one, the form is for a new shoot. */
		shoot?: Shoot;
		submitLabel: string;
		onsave: (details: ShootDetails & { clientEmail: string }) => Promise<unknown>;
	}
	let { shoot, submitLabel, onsave }: Props = $props();

	// The form starts from the shoot, then belongs to whoever is typing
	// svelte-ignore state_referenced_locally
	const start = shoot;
	let title = $state(start?.title ?? '');
	let clientEmail = $state(start?.clientEmail ?? '');
	let scheduledDate = $state(start?.scheduledDate?.slice(0, 10) ?? '');
	let location = $state(start?.location ?? '');
	let language = $state<'fr' | 'en'>(start?.language ?? 'fr');
	let isSaving = $state(false);
	let problem = $state('');

	const submit = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		isSaving = true;
		problem = '';
		try {
			await onsave({ title, clientEmail, language, location, ...(scheduledDate && { scheduledDate }) });
		} catch (error) {
			problem = error instanceof ApiError && error.status === 400 ? m.invalid_fields() : m.action_failed();
		} finally {
			isSaving = false;
		}
	};
</script>

<form onsubmit={submit} class="max-w-md space-y-4">
	<label class="field">
		<span>{m.field_title()}</span>
		<input required maxlength="100" bind:value={title} aria-describedby="title-hint" class="input" />
		<small id="title-hint">{m.field_title_hint()}</small>
	</label>
	{#if !shoot}
		<label class="field">
			<span>{m.field_client()}</span>
			<input type="email" required bind:value={clientEmail} class="input" />
		</label>
	{/if}
	<label class="field">
		<span>{m.field_date()}</span>
		<input type="date" required={Boolean(shoot?.scheduledDate)} bind:value={scheduledDate} class="input" />
	</label>
	<label class="field">
		<span>{m.field_location()}</span>
		<input maxlength="500" bind:value={location} class="input" />
	</label>
	<label class="field">
		<span>{m.field_language()}</span>
		<select bind:value={language} class="select">
			<option value="fr" lang="fr">Français</option>
			<option value="en" lang="en">English</option>
		</select>
	</label>
	{#if problem}<p role="alert">{problem}</p>{/if}
	<button class="btn btn-primary" disabled={isSaving}>{submitLabel}</button>
</form>
