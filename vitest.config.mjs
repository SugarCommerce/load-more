/**
 * The script's unit tests: Vitest, which `wp-scripts test-unit-js` runs,
 * in a jsdom page. WordPress's own modules, which a page's import map
 * resolves, are stand-ins here (tests/js/support/).
 */
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const support = ( file ) =>
	fileURLToPath( new URL( `./tests/js/support/${ file }`, import.meta.url ) );

export default defineConfig( {
	resolve: {
		alias: {
			'@wordpress/interactivity-router': support( 'router.js' ),
			'@wordpress/interactivity': support( 'interactivity.js' ),
		},
	},
	test: {
		environment: 'jsdom',
		include: [ 'tests/js/**/*.test.js' ],
		globals: false,
	},
} );
