<script lang="ts">
	import type { Picture } from '$lib/pictures';
	import Photo from './Photo.svelte';

	interface Props {
		/** In colour, under an arch. */
		first: Picture;
		/** In black and white, in front. */
		second: Picture;
		script?: string;
		positions?: [string, string];
		/** For photos with text above them, which the upper line would cross. */
		isUnderText?: boolean;
	}
	let { first, second, script, positions = ['50% 50%', '50% 50%'], isUnderText = false }: Props = $props();

	const sizes = '(min-width: 768px) 350px, 56vw';
</script>

<div class="relative mx-auto aspect-[1/1.06] w-full max-w-[620px]">
	<span class="hairline bottom-0 left-[52%] w-px {isUnderText ? 'top-0' : '-top-[120px]'}"></span>
	<span class="hairline -left-20 bottom-0 h-px w-[calc(52%+80px)]"></span>
	<Photo picture={first} {sizes} position={positions[0]} class="arch absolute left-0 top-0 h-[74%] w-[56%]" />
	<Photo picture={second} {sizes} position={positions[1]} class="black-and-white absolute right-0 top-[22%] h-[72%] w-[56%]" />
	{#if script}
		<span class="script-on-photo absolute left-[3%] top-[60%] whitespace-nowrap text-[clamp(38px,4.4vw,60px)]">{script}</span>
	{/if}
</div>
