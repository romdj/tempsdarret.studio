<script lang="ts">
	import { goto } from '$app/navigation';
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
	import { createShoot, type ShootDetails } from '$lib/studio/api';
	import ShootForm from '$lib/studio/ShootForm.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const create = async (details: ShootDetails & { clientEmail: string }): Promise<void> => {
		const { id } = await createShoot({ ...details, photographerId: data.session?.email ?? '' });
		await goto(localizeHref(`/shoots/${id}`));
	};
</script>

<h1 class="mb-8 text-3xl">{m.new_shoot()}</h1>
<p class="mb-4">{m.create_shoot_hint()}</p>
<ShootForm submitLabel={m.create_shoot()} onsave={create} />
