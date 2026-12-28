<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '$lib/api';
	import { formatTime } from '$lib/format';
	import { m } from '$lib/paraglide/messages';
	import { retryEmail, type Email } from './api';

	let { emails }: { emails: Email[] } = $props();

	let problem = $state('');

	const types: Record<string, () => string> = {
		'magic-link': m.email_link,
		'guest-invitation': m.email_guest,
		'photos-ready': m.email_ready,
		'archive-ready': m.email_zip,
		'contact-request': m.email_contact
	};
	const statusOf = ({ status, sentAt }: Email): string => ({
		pending: m.status_pending(),
		sent: m.status_sent({ date: sentAt ? formatTime(sentAt) : '' }),
		failed: m.status_failed(),
		simulated: m.status_simulated()
	})[status];

	const retry = async (id: string): Promise<void> => {
		problem = '';
		try {
			await retryEmail(id);
			await invalidateAll();
		} catch (error) {
			problem = error instanceof ApiError && error.code === 'LINK_EXPIRED' ? m.email_link_expired() : m.action_failed();
		}
	};
</script>

{#if problem}<p role="alert" class="mb-4">{problem}</p>{/if}
<ul class="border-b border-ink">
	{#each emails as email (email.id)}
		<li class="space-y-1 border-t border-ink py-4">
			<p>{(types[email.type] ?? m.email_other)()}, {email.recipient}</p>
			<p class="italic">{formatTime(email.createdAt)}. {statusOf(email)}</p>
			{#if email.status === 'failed'}
				<button class="btn btn-sm" onclick={async () => retry(email.id)}>{m.upload_resend()}</button>
			{/if}
		</li>
	{/each}
</ul>
