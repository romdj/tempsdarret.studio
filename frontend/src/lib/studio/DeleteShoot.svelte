<script lang="ts">
	import { goto } from '$app/navigation';
	import { ApiError, type Shoot } from '$lib/api';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { deleteShoot } from './api';

	interface Props {
		shoot: Shoot;
		imageCount: number;
		/** While files are being uploaded. */
		isBlocked: boolean;
	}
	let { shoot, imageCount, isBlocked }: Props = $props();

	let typed = $state('');
	let isDeleting = $state(false);
	let hasFailed = $state(false);

	const isConfirmed = $derived(typed.trim() === shoot.title.trim());

	const submit = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		if (!isConfirmed) {
			return;
		}
		isDeleting = true;
		hasFailed = false;
		try {
			await deleteShoot(shoot.id);
		} catch (error) {
			// Already deleted, in another window or by a request whose answer was lost
			if (!(error instanceof ApiError && error.status === 404)) {
				hasFailed = true;
				isDeleting = false;
				return;
			}
		}
		await goto(localizeHref('/shoots'), { replaceState: true });
	};
</script>

<details class="mt-16 border-t border-ink pt-5">
	<summary class="label-caps w-fit py-3">{m.delete_shoot()}</summary>
	<form onsubmit={submit} class="mt-4 max-w-md space-y-4">
		<p>{m.delete_shoot_warning({ count: imageCount, email: shoot.clientEmail ?? '' })}</p>
		<label class="block">
			{m.delete_shoot_type({ title: shoot.title })}
			<input bind:value={typed} autocomplete="off" class="input mt-2" />
		</label>
		{#if isBlocked}<p>{m.delete_shoot_busy()}</p>{/if}
		{#if hasFailed}<p role="alert">{m.action_failed()}</p>{/if}
		<button class="btn btn-error" disabled={!isConfirmed || isDeleting || isBlocked}>{m.delete_shoot_confirm()}</button>
	</form>
</details>
