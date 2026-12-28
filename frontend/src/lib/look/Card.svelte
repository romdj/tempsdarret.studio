<script lang="ts">
	import type { Picture } from '$lib/pictures';
	import Photo from './Photo.svelte';

	interface Props {
		picture: Picture;
		label: string;
		href: string;
		position?: string;
		isArch?: boolean;
	}
	let { picture, label, href, position, isArch = false }: Props = $props();
</script>

<a {href} class="relative block w-full max-w-[340px]">
	<span class="zooms" class:arch={isArch}>
		<Photo {picture} sizes="(min-width: 768px) 340px, 80vw" {position} class="aspect-[.78] w-full" />
	</span>
	<span
		class="label-caps absolute bg-tab {isArch
			? '-left-2.5 bottom-7 px-5 py-[11px]'
			: '-top-[26px] right-[18px] rotate-180 px-[9px] py-5 [text-orientation:sideways] [writing-mode:vertical-rl]'}"
	>{label}</span>
</a>
