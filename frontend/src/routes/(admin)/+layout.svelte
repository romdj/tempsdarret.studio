<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import { localizeHref } from '$lib/paraglide/runtime';
</script>

<div class="min-h-screen bg-base-100">
	<!-- Admin Navigation -->
	<nav class="navbar bg-primary text-primary-content shadow-lg">
		<div class="container mx-auto">
			<div class="flex-1">
				<a href={localizeHref('/dashboard')} class="btn btn-ghost text-xl">Admin Dashboard</a>
			</div>
			<div class="flex-none">
				<ul class="menu menu-horizontal px-1">
					<li><a href={localizeHref('/dashboard')}>Dashboard</a></li>
					<li><a href={localizeHref('/messages')}>Message Flow</a></li>
					<li><a href={localizeHref('/')}>Public Site</a></li>
					<li>
						<form method="POST" action={localizeHref('/logout')}><button>{m.sign_out()}</button></form>
					</li>
				</ul>
			</div>
		</div>
	</nav>

	<!-- Page Content -->
	<main class="container mx-auto px-4 py-8">
		<slot />
	</main>
</div>
