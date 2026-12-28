<script lang="ts" generics="Item extends { width: number; height: number }">
	import type { Snippet } from 'svelte';

	interface Props {
		items: Item[];
		key: (item: Item) => string;
		/** The height of a row, before it is stretched to fill the page. */
		height: string;
		/** Keeps the last row from growing too much. */
		maxHeight: string;
		children: Snippet<[Item]>;
	}
	let { items, key, height, maxHeight, children }: Props = $props();
</script>

<!-- Every photo grows by its shape, so all the photos of a row have the same height and none is cropped -->
<ul class="flex flex-wrap justify-center gap-1.5">
	{#each items as item (key(item))}
		{@const ratio = item.width / item.height}
		<li
			class="relative min-w-0"
			style:flex="{ratio * 10} 1 calc({height} * {ratio})" style:max-width="calc({maxHeight} * {ratio})"
			style:aspect-ratio={ratio}
		>
			{@render children(item)}
		</li>
	{/each}
</ul>
