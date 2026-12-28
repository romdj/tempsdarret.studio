import daisyui from 'daisyui';

const cream = '#faf7f1';
const sand = '#e8e0d0';
const ink = '#161514';

/** @type {import('tailwindcss').Config} */
export default {
	content: ['./src/**/*.{html,js,svelte,ts}'],
	theme: {
		extend: {
			colors: {
				cream,
				sand,
				ink,
				lake: '#c5cdca',
				beige: '#dccab6',
				tab: '#d0baa0'
			},
			fontFamily: {
				display: ['Bodoni Moda Variable', 'Didot', 'serif'],
				script: ['WindSong', 'cursive'],
				label: ['Cabin', 'Arial', 'sans-serif'],
				serif: ['Crimson Text', 'Georgia', 'serif']
			},
			spacing: {
				// The space on both sides of a page
				page: 'clamp(24px, 5vw, 80px)'
			},
			maxWidth: {
				page: '1240px'
			}
		}
	},
	plugins: [daisyui],
	daisyui: {
		themes: [
			{
				tempsdarret: {
					primary: ink,
					'primary-content': '#ffffff',
					secondary: '#c5cdca',
					'secondary-content': ink,
					accent: '#d0baa0',
					'accent-content': ink,
					neutral: ink,
					'neutral-content': cream,
					'base-100': cream,
					'base-200': sand,
					'base-300': '#dccab6',
					'base-content': ink,
					info: '#c5cdca',
					success: '#c5cdca',
					warning: '#d0baa0',
					error: '#8c2f22',
					'error-content': '#ffffff',
					'--rounded-box': '0',
					'--rounded-btn': '0',
					'--rounded-badge': '0'
				}
			}
		],
		base: true,
		styled: true,
		utils: true
	}
};
