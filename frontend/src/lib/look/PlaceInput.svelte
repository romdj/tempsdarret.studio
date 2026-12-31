<script lang="ts">
	import { findTowns } from '$lib/content/towns';
	import { getLocale } from '$lib/paraglide/runtime';

	interface Props {
		label: string;
		value: string;
	}
	let { label, value = $bindable() }: Props = $props();

	const id = $props.id();
	let isTyping = $state(false);
	let current = $state(-1);
	const towns = $derived(isTyping ? findTowns(value, getLocale()) : []);
	const isOpen = $derived(towns.length > 0);

	const close = (): void => {
		isTyping = false;
		current = -1;
	};
	const choose = (name: string): void => {
		value = name;
		close();
	};
	const onkeydown = (event: KeyboardEvent): void => {
		if (!isOpen) {
			return;
		}
		if (event.key === 'ArrowDown') {
			current = (current + 1) % towns.length;
		} else if (event.key === 'ArrowUp') {
			current = current > 0 ? current - 1 : towns.length - 1;
		} else if (event.key === 'Enter') {
			const town = towns[Math.max(current, 0)];
			if (town) {
				choose(town.name);
			}
		} else if (event.key === 'Escape') {
			close();
		} else {
			return;
		}
		event.preventDefault();
	};
</script>

<div class="field">
	<label for={id} class="label-caps mb-2 block">{label}</label>
	<div class="relative">
		<input
			{id} maxlength="200" autocomplete="off" class="input" bind:value
			role="combobox" aria-autocomplete="list" aria-expanded={isOpen} aria-controls="{id}-towns"
			aria-activedescendant={isOpen && current >= 0 ? `${id}-${current}` : undefined}
			oninput={() => { isTyping = true; current = -1; }} {onkeydown} onblur={close}
		/>
		<ul
			id="{id}-towns" role="listbox" aria-label={label} hidden={!isOpen}
			class="absolute inset-x-0 top-full z-10 -mt-px border border-ink bg-cream"
		>
			{#each towns as { name, canton }, index (name)}
				<!-- The keyboard stays in the field, which handles the arrows and Enter -->
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id="{id}-{index}" role="option" aria-selected={index === current}
					class="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3.5 text-xl leading-tight hover:bg-lake
						{index === current ? 'bg-lake' : ''}"
					onmousedown={(event) => event.preventDefault()} onclick={() => choose(name)}
				>
					{name}<span class="font-label text-sm tracking-widest">{canton}</span>
				</li>
			{/each}
		</ul>
	</div>
</div>
