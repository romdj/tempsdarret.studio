<script lang="ts">
	import { request } from '$lib/api';
	import { formatDay } from '$lib/format';
	import ChoiceLine from '$lib/look/ChoiceLine.svelte';
	import Duo from '$lib/look/Duo.svelte';
	import PlaceInput from '$lib/look/PlaceInput.svelte';
	import { m } from '$lib/paraglide/messages';
	import { picture } from '$lib/pictures';

	const types = [m.request_portrait(), m.request_party(), m.request_business(), m.request_other()] as const;

	let type = $state<string>(types[0]);
	let date = $state('');
	let place = $state('');
	let name = $state('');
	let email = $state('');
	let message = $state('');
	// Left empty by people, filled in by programs
	let website = $state('');
	let status = $state<'idle' | 'sending' | 'sent' | 'failed'>('idle');

	const submit = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		status = 'sending';
		// Romain reads all of it in one email
		const details = [type, date && formatDay(date), place.trim()].filter(Boolean).join('\n');
		try {
			await request('/contact', { method: 'POST', body: { name, email, message: `${details}\n\n${message}`, website } });
			status = 'sent';
		} catch {
			status = 'failed';
		}
	};
</script>

<svelte:head>
	<title>{m.contact()} · Temps d’Arrêt</title>
</svelte:head>

<section class="flex-1 overflow-hidden bg-lake">
	<div class="page grid items-start gap-x-[clamp(40px,7vw,104px)] gap-y-12 pb-[clamp(72px,7vw,104px)] pt-[clamp(52px,5vw,76px)] md:grid-cols-2">
		<div class="space-y-5 text-center md:text-left">
			<h1 class="display !text-[clamp(30px,3.4vw,48px)]">{m.contact_question()}</h1>
			<p class="italic">{m.contact_promise()}</p>
			<div>
				<p><a href="tel:+41795935900" class="inline-flex min-h-11 items-center underline underline-offset-4">+41 79 593 59 00</a></p>
				<p>{m.contact_area()}</p>
				<p>{m.price()}</p>
			</div>
			<div class="hidden pt-6 md:block">
				<Duo first={picture('boules')} second={picture('fenetre')} positions={['50% 40%', '50% 65%']} isUnderText />
			</div>
		</div>
		{#if status === 'sent'}
			<p role="status" class="self-center border border-ink bg-cream p-8 text-center italic">{m.contact_sent()}</p>
		{:else}
			<form onsubmit={submit} class="space-y-6">
				<ChoiceLine legend={m.request_type()} options={types} bind:value={type} />
				<div class="grid items-end gap-5 sm:grid-cols-2">
					<label class="field"><span>{m.contact_date()}</span><input type="date" class="input" bind:value={date} /></label>
					<PlaceInput label={m.contact_place()} bind:value={place} />
					<label class="field">
						<span>{m.contact_name()}</span>
						<input autocomplete="name" maxlength="100" required class="input" bind:value={name} />
					</label>
					<label class="field">
						<span>{m.contact_email()}</span>
						<input type="email" autocomplete="email" required class="input" bind:value={email} />
					</label>
				</div>
				<input class="hidden" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" bind:value={website} />
				<label class="field">
					<span>{m.contact_message()}</span>
					<textarea rows="5" maxlength="4500" required class="textarea leading-normal" bind:value={message}></textarea>
				</label>
				{#if status === 'failed'}<p role="alert">{m.contact_failed()}</p>{/if}
				<button class="btn btn-primary w-full !py-[17px]" disabled={status === 'sending'}>{m.contact_send()}</button>
			</form>
		{/if}
	</div>
</section>
