<script lang="ts">
	interface Props {
		legend: string;
		/** Four of them: the first and third above the line, the others below. */
		options: readonly [string, string, string, string];
		value: string;
	}
	let { legend, options, value = $bindable() }: Props = $props();

	const name = $props.id();
	const current = $derived(options.indexOf(value));
	const places = ['col-start-1 row-start-1', 'col-start-3 row-start-3', 'col-start-5 row-start-1', 'col-start-7 row-start-3'];
	const positionOf = (index: number): string => `${(index + 1) * 20}%`;

	/** Moves the cursor to the choice nearest to the pointer. */
	const follow = (event: PointerEvent & { currentTarget: HTMLElement }): void => {
		const { left, width } = event.currentTarget.getBoundingClientRect();
		const nearest = Math.round(((event.clientX - left) / width) * 5) - 1;
		value = options[Math.max(0, Math.min(3, nearest))] ?? value;
	};
</script>

<fieldset class="min-w-0">
	<legend class="label-caps mb-2">{legend}</legend>
	<div class="grid grid-cols-10">
		{#each options as option, index (option)}
			<label
				class="col-span-4 {places[index]} relative flex min-h-12 cursor-pointer justify-center text-balance px-1.5 py-1 text-center
					text-xl leading-tight focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ink
					{index % 2 ? 'items-start' : 'items-end'}"
			>
				<input type="radio" {name} value={option} bind:group={value} class="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" />
				<span class="decoration-1 underline-offset-[6px] peer-checked:underline peer-hover:underline">{option}</span>
			</label>
		{/each}
		<!-- For the pointer only: the choices above and below do the same with the keyboard -->
		<div
			aria-hidden="true" class="relative col-span-10 row-start-2 h-20 cursor-grab touch-pan-y select-none"
			onpointerdown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); follow(event); }}
			onpointermove={(event) => { if (event.buttons) { follow(event); } }}
		>
			<span class="hairline inset-x-0 top-10 h-px"></span>
			{#each options as option, index (option)}
				{#if index % 2}
					{#each [48, 59, 70] as top (top)}
						<span class="hairline -ml-[2.5px] h-[5px] w-[5px] rounded-full" style:left={positionOf(index)} style:top="{top}px"></span>
					{/each}
				{:else}
					<span class="hairline top-2.5 h-[30px] w-px" style:left={positionOf(index)}></span>
					<span
						class="hairline top-1 -ml-1 h-[9px] w-[9px] [clip-path:polygon(50%_0,100%_100%,0_100%)]" style:left={positionOf(index)}
					></span>
				{/if}
			{/each}
			<span
				class="hairline top-[27px] -ml-[13px] h-[26px] w-[26px] rounded-[50%_0_50%_50%] transition-[left,transform] duration-500
					{current % 2 ? 'rotate-[135deg]' : '-rotate-45'}"
				style:left={positionOf(current)}
			></span>
		</div>
	</div>
</fieldset>
