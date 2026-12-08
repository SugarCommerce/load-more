/**
 * "Load more" in a real browser, on pages served here with WordPress's own
 * Interactivity API and router (from the WordPress this package sits in,
 * or `WP_CORE_DIR`).
 *
 * Three Query Loops of seven posts, three a page: one the router does not
 * draw (its items are copied in), one that is a router region (the router
 * draws them, so a card's directives work on the new ones), and one that
 * loads as it scrolls. Each ends with "All 7 shown", fires the loaded
 * event, and a reload adds what was loaded again.
 *
 * Run:
 *   npm run test:browser
 *
 * Environment:
 *   WP_CORE_DIR  The WordPress whose modules are used (default: the one
 *                this package sits in).
 *   PW_CHANNEL   The browser channel (default `chrome`).
 */
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = resolve( dirname( fileURLToPath( import.meta.url ) ), '../..' );

/**
 * The WordPress whose script modules the pages load.
 *
 * @return {string} Its root folder.
 */
function wordpress() {
	const candidates = [ process.env.WP_CORE_DIR ].filter( Boolean );

	for ( let dir = pkg; dirname( dir ) !== dir; dir = dirname( dir ) ) {
		candidates.push( dir );
	}

	const root = candidates.find( ( dir ) =>
		existsSync(
			join( dir, 'wp-includes/js/dist/script-modules/interactivity' )
		)
	);

	if ( ! root ) {
		throw new Error(
			'No WordPress found above this package: set WP_CORE_DIR to one.'
		);
	}

	return join( root, 'wp-includes/js/dist/script-modules' );
}

const modules = wordpress();

// A card's button with a directive: it works only where the
// Interactivity API has drawn the card.
const CARD = `import { store, getContext } from '@wordpress/interactivity';
store( 'test/card', { actions: { toggle() { const c = getContext(); c.on = ! c.on; } } } );`;

const IMPORTS = JSON.stringify( {
	imports: {
		'@wordpress/interactivity': '/wp/interactivity/index.min.js',
		'@wordpress/interactivity-router':
			'/wp/interactivity-router/index.min.js',
		'@wordpress/a11y': '/wp/a11y/index.min.js',
	},
} );

/**
 * One page of a list.
 *
 * @param {string} list Which list: `plain`, `routed` or `scroll`.
 * @param {number} n    The page.
 * @return {string} The page's markup.
 */
function page( list, n ) {
	const ids = [ 1, 2, 3, 4, 5, 6, 7 ].slice( ( n - 1 ) * 3, n * 3 );
	const items = ids
		.map(
			( id ) =>
				`<li class="wp-block-post post-${ id }" style="height:${
					'scroll' === list ? 700 : 60
				}px"><a href="/p/${ id }/">Post ${ id }</a>` +
				`<button type="button" data-wp-interactive="test/card" data-wp-context='{"on":false}' data-wp-on--click="actions.toggle" data-wp-bind--aria-pressed="context.on" aria-pressed="false">Save</button></li>`
		)
		.join( '' );
	const next =
		n < 3
			? `<nav class="wp-block-query-pagination sugarcommerce-load-more" data-sugarcommerce-load="${
					'scroll' === list ? 'scroll' : 'more'
				}" data-label-loading="Loading…" data-label-loaded="%d more loaded" data-label-end="All 7 shown">` +
				`<a class="wp-block-query-pagination-next wp-element-button sugarcommerce-load-more__button" href="/${ list }/page/${
					n + 1
				}/">Load more</a><span class="sugarcommerce-load-more__status" role="status" aria-live="polite"></span></nav>`
			: '';
	const region =
		'plain' === list
			? ''
			: ' data-wp-interactive="sugarcommerce/load-more" data-wp-router-region="sugarcommerce-load-more-1"';

	return `<!doctype html><html><head><meta charset="utf-8"><title>${ list } ${ n }</title>
<link rel="stylesheet" id="sugarcommerce-load-more-css" href="/assets/css/load-more.css">
<script type="importmap">${ IMPORTS }</script>
<script type="application/json" id="wp-script-module-data-@wordpress/interactivity">{"config":{"core/router":{}}}</script>
</head><body>
<main><h1>${ list }</h1><div class="wp-block-query"${ region }><ul class="wp-block-post-template">${ items }</ul>${ next }</div></main>
<script type="module" src="/wp/interactivity/index.min.js" id="@wordpress/interactivity-js-module"></script>
<script type="module" src="/card.js" id="test-card-js-module"></script>
<script type="module" src="/assets/js/load-more.js" id="sugarcommerce-load-more-js-module"></script>
<script>window.loaded = []; document.addEventListener( 'sugarcommerce-load-more:loaded', ( e ) => window.loaded.push( { ...e.detail, from: e.target.className } ) );</script>
</body></html>`;
}

let server;
let base;

test.beforeAll( async () => {
	server = createServer( ( request, response ) => {
		const path = new URL( request.url, 'http://x' ).pathname;
		const send = ( type, body ) => {
			response.writeHead( 200, { 'Content-Type': type } );
			response.end( body );
		};
		const listed = /^\/(plain|routed|scroll)\/(?:page\/(\d)\/)?$/.exec(
			path
		);

		if ( listed ) {
			return send(
				'text/html',
				page( listed[ 1 ], +( listed[ 2 ] || 1 ) )
			);
		}

		if ( '/card.js' === path ) {
			return send( 'text/javascript', CARD );
		}

		if ( path.startsWith( '/wp/' ) ) {
			return send(
				'text/javascript',
				readFileSync( join( modules, path.slice( 4 ) ) )
			);
		}

		if ( path.startsWith( '/assets/' ) ) {
			return send(
				path.endsWith( '.css' ) ? 'text/css' : 'text/javascript',
				readFileSync( join( pkg, path ) )
			);
		}

		response.writeHead( 404 );
		response.end();
	} );

	await new Promise( ( done ) => server.listen( 0, '127.0.0.1', done ) );
	base = `http://127.0.0.1:${ server.address().port }`;
} );

test.afterAll( () => server.close() );

/**
 * The posts the list shows, by id.
 *
 * @param {import('@playwright/test').Page} browser The page.
 * @return {Promise<string[]>} Their ids.
 */
const shown = ( browser ) =>
	browser.$$eval( '.wp-block-post-template > li', ( items ) =>
		items.map( ( item ) => /post-(\d+)/.exec( item.className )[ 1 ] )
	);

/**
 * Wait for the list to have so many posts.
 *
 * @param {import('@playwright/test').Page} browser The page.
 * @param {number}                          count   How many.
 * @return {Promise<void>} Settles once it has.
 */
const until = ( browser, count ) =>
	expect
		.poll( () => shown( browser ).then( ( ids ) => ids.length ) )
		.toBe( count );

for ( const list of [ 'plain', 'routed' ] ) {
	test( `${ list }: the button adds each page, then says all are shown`, async ( {
		page: browser,
	} ) => {
		const errors = [];

		browser.on( 'pageerror', ( error ) => errors.push( error.message ) );
		await browser.goto( `${ base }/${ list }/` );
		await browser.waitForFunction( () =>
			document.querySelector( '[data-wp-interactive="test/card"]' )
		);

		await browser.click( '.sugarcommerce-load-more__button' );
		await until( browser, 6 );

		expect( await shown( browser ) ).toEqual( [
			'1',
			'2',
			'3',
			'4',
			'5',
			'6',
		] );
		await expect(
			browser.locator( '.sugarcommerce-load-more__status' )
		).toHaveText( '3 more loaded' );
		expect( new URL( browser.url() ).pathname ).toBe( `/${ list }/` );
		expect(
			await browser.evaluate( () => window.history.state )
		).toMatchObject( { sugarcommerceLoadMore: { 0: 1 } } );

		// The router drew the new cards: their directives work.
		if ( 'routed' === list ) {
			await browser.click( '.post-5 button' );
			await expect( browser.locator( '.post-5 button' ) ).toHaveAttribute(
				'aria-pressed',
				'true'
			);
		}

		await browser.focus( '.sugarcommerce-load-more__button' );
		await browser.keyboard.press( 'Enter' );
		await until( browser, 7 );

		await expect(
			browser.locator( '.sugarcommerce-load-more__end' )
		).toHaveText( 'All 7 shown' );
		await expect(
			browser.locator( '.sugarcommerce-load-more__button' )
		).toHaveCount( 0 );
		expect(
			await browser.evaluate(
				() => document.body.ownerDocument.activeElement.textContent
			)
		).toBe( 'Post 7' );

		const heard = await browser.evaluate( () => window.loaded );

		expect( heard.map( ( { ids } ) => ids ) ).toEqual( [
			[ '4', '5', '6' ],
			[ '7' ],
		] );
		expect( heard[ 1 ] ).toMatchObject( { pages: 1, next: '' } );
		expect( heard[ 0 ].from ).toContain( 'wp-block-query' );

		// A reload adds both pages again.
		await browser.reload();
		await until( browser, 7 );
		await expect(
			browser.locator( '.sugarcommerce-load-more__end' )
		).toHaveText( 'All 7 shown' );

		expect( errors ).toEqual( [] );
	} );
}

test( 'scroll: the next pages load as the list nears the screen', async ( {
	page: browser,
} ) => {
	await browser.setViewportSize( { width: 800, height: 700 } );
	await browser.goto( `${ base }/scroll/` );
	await browser.waitForFunction( () =>
		document.querySelector( '[data-wp-interactive="test/card"]' )
	);

	expect( await shown( browser ) ).toHaveLength( 3 );

	await browser.mouse.wheel( 0, 1500 );
	await until( browser, 6 );

	await browser.mouse.wheel( 0, 2100 );
	await until( browser, 7 );

	await expect(
		browser.locator( '.sugarcommerce-load-more__end' )
	).toHaveText( 'All 7 shown' );

	// The router drew them: a card that came works.
	await browser.click( '.post-7 button' );
	await expect( browser.locator( '.post-7 button' ) ).toHaveAttribute(
		'aria-pressed',
		'true'
	);
} );
