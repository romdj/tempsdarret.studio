<script lang="ts">
	import type { Picture } from '$lib/pictures';
	import Photo from './Photo.svelte';

	interface Props {
		picture: Picture;
		script: string;
		label: string;
		href: string;
		position?: string;
	}
	let { picture, script, label, href, position }: Props = $props();
</script>

<section class="relative bg-[#0d0c0b]">
	<Photo {picture} sizes="100vw" {position} class="h-[clamp(360px,38vw,560px)] w-full opacity-60 grayscale" />
	<div
		class="absolute inset-0 flex flex-col items-center justify-end gap-4 px-6 pb-8 text-center text-white
			md:right-auto md:w-[42%] md:justify-center md:gap-6 md:pb-0 md:pl-page"
	>
		<p class="script-on-photo text-[clamp(42px,5.2vw,76px)] !leading-[1.15]">{script}</p>
		<a {href} class="btn">{label}</a>
	</div>
</section>
