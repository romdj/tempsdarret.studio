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

<div class="flex flex-1 flex-col items-center bg-lake px-page py-[clamp(64px,8vw,120px)] text-center">
	<h1 class="display display-xl mb-8">{m.client_area()}</h1>
	{#if status === 'sent'}
		<p role="status" class="max-w-md italic">{m.login_sent({ email })}</p>
	{:else}
		<form onsubmit={submit} class="w-full max-w-md space-y-6">
			<p class="italic">{m.login_intro()}</p>
			<label class="field">
				<span>{m.email_address()}</span>
				<input
					type="email" autocomplete="email" required bind:value={email}
					class="input text-center"
				/>
			</label>
			{#if status === 'invalid' || status === 'failed'}
				<p role="alert">{status === 'invalid' ? m.login_invalid() : m.error_unavailable()}</p>
			{/if}
			<button class="btn btn-primary w-full !py-[17px]" disabled={status === 'sending'}>{m.login_send()}</button>
		</form>
	{/if}
</div>
