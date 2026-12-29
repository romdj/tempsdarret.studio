<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { signOutDevice } from '$lib/api';
	import { describeDevice } from '$lib/device';
	import { formatDate } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let isBusy = $state(false);
	let hasFailed = $state(false);

	const signOut = async (id: string): Promise<void> => {
		isBusy = true;
		hasFailed = false;
		try {
			await signOutDevice(id);
		} catch {
			hasFailed = true;
		}
		await invalidateAll();
		isBusy = false;
	};
</script>

<svelte:head>
	<title>{m.my_devices()} · Temps d’Arrêt</title>
</svelte:head>

<div class="flex-1 bg-lake px-page pb-28 pt-[clamp(44px,5vw,72px)]">
	<div class="mx-auto max-w-[760px]">
		<h1 class="display display-xl mb-6 text-center">{m.my_devices()}</h1>
		<p class="mb-12 text-center italic">{m.my_devices_hint()}</p>
		{#if hasFailed}<p role="alert" class="mb-4">{m.action_failed()}</p>{/if}
		<ul class="border-b border-ink">
			{#each data.devices as device (device.id)}
				<li class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink py-4">
					<p class="mr-auto">
						{m.device_since({ device: describeDevice(device.device) || m.unknown_device(), date: formatDate(device.signedInAt) })}
					</p>
					{#if device.isCurrent}
						<!-- This one signs out from the menu -->
						<span class="label-caps">{m.this_device()}</span>
					{:else}
						<button class="btn btn-sm" disabled={isBusy} onclick={async () => signOut(device.id)}>{m.sign_device_out()}</button>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
</div>
