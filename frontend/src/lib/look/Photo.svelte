<script lang="ts">
	import type { Picture } from '$lib/pictures';

	interface Props {
		picture: Picture;
		/** How wide the photo is shown, for the browser to choose a file. */
		sizes: string;
		/** The part to keep when the photo is cropped. */
		position?: string;
		/** For the first photo of a page. */
		isFirst?: boolean;
		class?: string;
	}
	let { picture, sizes, position = '50% 50%', isFirst = false, class: classes = '' }: Props = $props();
</script>

<img
	src={picture.src} srcset={picture.srcset} {sizes} width={picture.width} height={picture.height} alt={picture.alt}
	loading={isFirst ? 'eager' : 'lazy'} fetchpriority={isFirst ? 'high' : undefined}
	class="object-cover {classes}" style:object-position={position}
/>
