<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ApiError, listDevices, removeGuest, signOutDevice, type Device, type Shoot } from '$lib/api';
	import { describeDevice } from '$lib/device';
	import { formatDate } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { sendNewLink, type Invitation } from './api';

	let { shoot, people }: { shoot: Shoot; people: Invitation[] } = $props();

	let devices = $state<Record<string, Device[]>>({});
	let message = $state('');

	/** Runs one action and says how it went. */
	const act = async (action: () => Promise<unknown>, success = ''): Promise<void> => {
		message = '';
		try {
			await action();
			message = success;
		} catch (error) {
			message = error instanceof ApiError && error.status === 429 ? m.too_many_links() : m.action_failed();
		}
	};
	const showDevices = async (email: string): Promise<void> => act(async () => {
		devices[email] = await listDevices(email);
	});
	const signOut = async (email: string, id: string): Promise<void> => act(async () => {
		await signOutDevice(id);
		devices[email] = await listDevices(email);
	});
	const remove = async ({ id, clientEmail }: Invitation): Promise<void> => {
		if (confirm(m.remove_guest_confirm({ email: clientEmail }))) {
			await act(async () => {
				await removeGuest(id);
				await invalidateAll();
			});
		}
	};

	// Creating a shoot invites its client a moment later
	const isInvited = $derived(people.some(({ role }) => role === 'client'));
	$effect(() => {
		if (!isInvited) {
			const timer = setInterval(() => void invalidateAll(), 5000);
			return () => clearInterval(timer);
		}
	});
</script>

{#if message}<p role="status" class="mb-4">{message}</p>{/if}
{#if !isInvited}<p>{m.invitation_pending({ email: shoot.clientEmail ?? '' })}</p>{/if}
<ul class="border-b border-ink">
	{#each people as person (person.id)}
		{@const signedIn = devices[person.clientEmail]}
		<li class="space-y-3 border-t border-ink py-5 first:border-t-0 first:pt-0">
			<p>
				{person.clientEmail} ({person.role === 'guest' ? m.role_guest() : m.role_client()}).
				{m.invited_on({ date: formatDate(person.createdAt) })}
			</p>
			<p class="flex flex-wrap gap-2">
				<button class="btn btn-sm" onclick={async () => act(async () => sendNewLink(shoot.id, person), m.link_sent())}>
					{m.send_new_link()}
				</button>
				<button class="btn btn-sm" onclick={async () => showDevices(person.clientEmail)}>{m.show_devices()}</button>
				{#if person.role === 'guest'}
					<button class="btn btn-sm" onclick={async () => remove(person)}>{m.remove_guest()}</button>
				{/if}
			</p>
			{#if signedIn}
				<ul class="ml-4 space-y-1">
					{#each signedIn as device (device.id)}
						<li>
							{m.device_since({ device: describeDevice(device.device) || m.unknown_device(), date: formatDate(device.signedInAt) })}
							<button class="btn btn-xs" onclick={async () => signOut(person.clientEmail, device.id)}>
								{m.sign_device_out()}
							</button>
						</li>
					{:else}
						<li>{m.no_devices()}</li>
					{/each}
				</ul>
			{/if}
		</li>
	{/each}
</ul>
