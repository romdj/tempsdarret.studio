<script lang="ts">
	import { ApiError, request } from '$lib/api';
	import { m } from '$lib/paraglide/messages';

	let email = $state('');
	let status = $state<'idle' | 'sending' | 'sent' | 'invalid' | 'failed'>('idle');

	const submit = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		status = 'sending';
		try {
			await request('/magic-links', { method: 'POST', body: { email } });
			status = 'sent';
		} catch (error) {
			status = error instanceof ApiError && error.status === 400 ? 'invalid' : 'failed';
		}
	};
</script>

<svelte:head>
	<title>{m.client_area()} · Temps d’Arrêt</title>
</svelte:head>

<div class="mx-auto max-w-md px-4 py-24">
	<h1 class="mb-6 text-3xl">{m.client_area()}</h1>
	{#if status === 'sent'}
		<p role="status">{m.login_sent({ email })}</p>
	{:else}
		<form onsubmit={submit} class="space-y-4">
			<p>{m.login_intro()}</p>
			<label class="block">
				{m.email_address()}
				<input
					type="email" autocomplete="email" required bind:value={email}
					class="input input-bordered mt-1 w-full"
				/>
			</label>
			{#if status === 'invalid' || status === 'failed'}
				<p role="alert">{status === 'invalid' ? m.login_invalid() : m.error_unavailable()}</p>
			{/if}
			<button class="btn btn-primary" disabled={status === 'sending'}>{m.login_send()}</button>
		</form>
	{/if}
</div>
