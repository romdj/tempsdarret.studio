<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { ApiError, inviteGuest, removeGuest, type Guest } from '$lib/api';
	import { formatDate } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const shootId = $derived(page.params['id'] ?? '');
	let email = $state('');
	let isBusy = $state(false);
	let message = $state('');

	const refusals: Record<string, () => string> = {
		ALREADY_CLIENT: m.guest_is_client,
		TOO_MANY_GUESTS: m.guest_limit,
		TOO_MANY_EMAILS: m.guest_wait
	};

	/** Runs one action and says how it went. */
	const act = async (action: () => Promise<string>): Promise<void> => {
		isBusy = true;
		message = '';
		try {
			message = await action();
			await invalidateAll();
		} catch (error) {
			message = (error instanceof ApiError && refusals[error.code ?? ''] || m.action_failed)();
		}
		isBusy = false;
	};
	const send = async (to: string): Promise<string> => {
		await inviteGuest(shootId, to);
		return m.guest_invited({ email: to });
	};
	const invite = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		await act(async () => {
			const said = await send(email);
			email = '';
			return said;
		});
	};
	const remove = async (guest: Guest): Promise<void> => {
		if (confirm(m.remove_guest_confirm({ email: guest.email }))) {
			await act(async () => {
				await removeGuest(guest.id);
				return '';
			});
		}
	};
</script>

<svelte:head>
	<title>{m.share_gallery()} · Temps d’Arrêt</title>
</svelte:head>

<div class="flex-1 bg-lake px-page pb-28 pt-[clamp(44px,5vw,72px)]">
	<div class="mx-auto max-w-[760px]">
		<p class="text-center"><a href={localizeHref(`/galleries/${shootId}`)} class="link-caps">{m.back_to_gallery()}</a></p>
		<h1 class="display display-xl mb-6 mt-4 text-center">{m.share_gallery()}</h1>
		<p class="mb-10 text-center italic">{m.share_gallery_hint()}</p>

		<form onsubmit={invite} class="mx-auto mb-14 max-w-md space-y-4">
			<label class="field">
				<span>{m.guest_email()}</span>
				<input type="email" required maxlength="200" autocomplete="off" bind:value={email} class="input" />
			</label>
			<button class="btn btn-primary" disabled={isBusy}>{m.invite_guest()}</button>
			<p role="status">{message}</p>
		</form>

		<h2 class="display display-sm mb-6">{m.your_guests({ count: data.guests.length })}</h2>
		{#if data.guests.length === 0}
			<p class="italic">{m.no_guests()}</p>
		{:else}
			<ul class="border-b border-ink">
				{#each data.guests as guest (guest.id)}
					<li class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink py-4">
						<p class="mr-auto">
							<span class="break-all">{guest.email}</span><br />
							<span class="italic">{m.invited_on({ date: formatDate(guest.invitedAt) })}</span>
						</p>
						<button class="btn btn-sm" disabled={isBusy} onclick={async () => act(async () => send(guest.email))}>{m.send_new_link()}</button>
						<button class="btn btn-sm" disabled={isBusy} onclick={async () => remove(guest)}>{m.remove_guest()}</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
