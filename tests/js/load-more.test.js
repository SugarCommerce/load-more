/**
 * assets/js/load-more.js in a jsdom page: ids made unique on the way in,
 * the nav brought up to date, and a click adding the next page's items --
 * copied in where no router draws the loop, through the router where one
 * does -- with the loaded event, the history entry and the end.
 */
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import { calls } from './support/router.js';

let script;

/**
 * A page with one Query Loop of posts.
 *
 * @param {number[]} ids      The posts' ids. Each item's ids are by its
 *                            place on the page, so another page's clash.
 * @param {string}   next     The next page's address, or '' on the last.
 * @param {Object}   [region] Make the loop a router region.
 * @return {string} The page's markup.
 */
function page( ids, next, region = false ) {
	const items = ids
		.map(
			( id, n ) =>
				`<li class="wp-block-post post-${ id }"><a href="/p/${ id }/">Post ${ id }</a>` +
				`<label for="pick-${ n }">Pick</label><input id="pick-${ n }" type="radio" name="tier"></li>`
		)
		.join( '' );
	const nav = next
		? `<nav class="wp-block-query-pagination sugarcommerce-load-more" data-sugarcommerce-load="more" data-label-loading="Loading…" data-label-loaded="%d more loaded" data-label-end="All 7 shown">` +
			`<a class="wp-block-query-pagination-next sugarcommerce-load-more__button" href="${ next }">Load more</a>` +
			`<span class="sugarcommerce-load-more__status" role="status"></span></nav>`
		: '';
	const attributes = region
		? ' data-wp-interactive="sugarcommerce/load-more" data-wp-router-region="sugarcommerce-load-more-1"'
		: '';

	return `<!DOCTYPE html><html><head></head><body><main><div class="wp-block-query"${ attributes }><ul class="wp-block-post-template">${ items }</ul>${ nav }</div></main></body></html>`;
}

/**
 * Answer fetches from a map of addresses to markup.
 *
 * @param {Object<string, string>} pages Markup by path.
 * @return {Function} The mock.
 */
function serve( pages ) {
	const fetch = vi.fn( async ( url ) => {
		const path = new URL( url, window.location.href ).pathname;

		return {
			ok: path in pages,
			status: path in pages ? 200 : 404,
			url: new URL( url, window.location.href ).href,
			headers: new window.Headers( {
				'Content-Type': 'text/html; charset=UTF-8',
			} ),
			text: async () => pages[ path ],
		};
	} );

	window.fetch = fetch;

	return fetch;
}

/**
 * Show a page in the document.
 *
 * @param {string} html Its markup.
 */
function show( html ) {
	const doc = new window.DOMParser().parseFromString( html, 'text/html' );

	document.body.replaceWith( document.importNode( doc.body, true ) );
}

/**
 * Click the button and wait for what it brings.
 *
 * @param {Object} [init] The click's own options.
 * @return {Promise<void>} Settles once the page has settled.
 */
async function press( init = {} ) {
	document.querySelector( '.sugarcommerce-load-more__button' ).dispatchEvent(
		new window.MouseEvent( 'click', {
			bubbles: true,
			cancelable: true,
			...init,
		} )
	);

	await vi.waitFor( () =>
		expect(
			document.querySelector( '.sugarcommerce-load-more.is-loading' )
		).toBeNull()
	);
	await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );
}

/**
 *
 */
const ids = () =>
	Array.from(
		document.querySelectorAll( '.wp-block-post-template > li' ),
		script.postId
	);

beforeAll( async () => {
	script = await import( '../../assets/js/load-more.js' );
} );

beforeEach( () => {
	window.history.replaceState( null, '' );
	calls.length = 0;
} );

afterEach( () => {
	vi.restoreAllMocks();
} );

describe( 'ids', () => {
	it( 'reads a post id from its class', () => {
		const item = document.createElement( 'li' );

		item.className = 'wp-block-post post-42 type-post';
		expect( script.postId( item ) ).toBe( '42' );

		item.className = 'wp-block-post';
		expect( script.postId( item ) ).toBe( '' );
	} );

	it( 'makes an item’s ids and radio groups unique, and what names them', () => {
		const item = document.createElement( 'li' );

		item.innerHTML =
			'<button aria-controls="menu list">Open</button><ul id="menu"></ul><div id="list"></div>' +
			'<label for="menu">x</label><a href="#menu">x</a><a href="#elsewhere">y</a>' +
			'<input type="radio" name="tier" id="a"><input type="radio" name="tier" id="b"><input type="radio" name="size">';

		const taken = new Set( [ 'menu', 'menu-2', 'b' ] );
		const names = new Set( [ 'tier' ] );

		script.reid( item, taken, names );

		expect( item.querySelector( 'ul' ).id ).toBe( 'menu-3' );
		expect( item.querySelector( 'div' ).id ).toBe( 'list' );
		expect(
			item.querySelector( 'button' ).getAttribute( 'aria-controls' )
		).toBe( 'menu-3 list' );
		expect( item.querySelector( 'label' ).getAttribute( 'for' ) ).toBe(
			'menu-3'
		);
		expect( item.querySelectorAll( 'a' )[ 0 ].getAttribute( 'href' ) ).toBe(
			'#menu-3'
		);
		expect( item.querySelectorAll( 'a' )[ 1 ].getAttribute( 'href' ) ).toBe(
			'#elsewhere'
		);

		const radios = item.querySelectorAll( 'input' );

		expect( radios[ 0 ].name ).toBe( 'tier-2' );
		expect( radios[ 1 ].name ).toBe( 'tier-2' );
		expect( radios[ 1 ].id ).toBe( 'b-2' );
		expect( radios[ 2 ].name ).toBe( 'size' );
		expect( names.has( 'tier-2' ) ).toBe( true );
		expect( taken.has( 'menu-3' ) ).toBe( true );
	} );
} );

describe( 'the nav', () => {
	it( 'points at the page after, says how many came, and at the end gives way to the end words', () => {
		show( page( [ 1 ], '/page/2/' ) );

		const nav = document.querySelector( '.sugarcommerce-load-more' );

		script.settle( nav, 'http://localhost:3000/page/3/', 4 );

		expect(
			nav
				.querySelector( '.sugarcommerce-load-more__button' )
				.getAttribute( 'href' )
		).toBe( 'http://localhost:3000/page/3/' );

		expect(
			nav.querySelector( '.sugarcommerce-load-more__status' ).textContent
		).toBe( '4 more loaded' );

		// Said again, so a live region speaks again.
		script.settle( nav, 'http://localhost:3000/page/4/', 4 );

		expect(
			nav.querySelector( '.sugarcommerce-load-more__status' ).textContent
		).toBe( '4 more loaded.' );

		script.settle( nav, '', 3 );

		expect(
			nav.querySelector( '.sugarcommerce-load-more__button' )
		).toBeNull();
		expect(
			nav.querySelector( '.sugarcommerce-load-more__end' ).textContent
		).toBe( 'All 7 shown' );
		expect( nav.classList.contains( 'has-end' ) ).toBe( true );
		expect( nav.classList.contains( 'is-complete' ) ).toBe( true );
	} );

	it( 'without end words, the button just goes', () => {
		show( page( [ 1 ], '/page/2/' ) );

		const nav = document.querySelector( '.sugarcommerce-load-more' );

		nav.removeAttribute( 'data-label-end' );
		script.settle( nav, '', 1 );

		expect( nav.querySelector( 'a, p' ) ).toBeNull();
		expect( nav.classList.contains( 'has-end' ) ).toBe( false );
		expect( nav.classList.contains( 'is-complete' ) ).toBe( true );
	} );
} );

describe( 'a click', () => {
	it( 'copies the next page’s items in where no router draws the loop', async () => {
		const fetch = serve( {
			'/page/2/': page( [ 3, 4, 5 ], '/page/3/' ),
			'/page/3/': page( [ 6, 7 ], '' ),
		} );
		const heard = vi.fn();

		show( page( [ 1, 2, 3 ], '/page/2/' ) );
		document.addEventListener( 'sugarcommerce-load-more:loaded', heard );

		await press();

		// The one already shown is not shown twice.
		expect( ids() ).toEqual( [ '1', '2', '3', '4', '5' ] );
		expect( fetch ).toHaveBeenCalledTimes( 1 );
		expect( heard ).toHaveBeenCalledTimes( 1 );
		expect( heard.mock.calls[ 0 ][ 0 ].detail ).toEqual( {
			ids: [ '4', '5' ],
			pages: 1,
			next: 'http://localhost:3000/page/3/',
		} );
		expect( heard.mock.calls[ 0 ][ 0 ].target ).toBe(
			document.querySelector( '.wp-block-query' )
		);
		expect( window.history.state.sugarcommerceLoadMore ).toEqual( {
			0: 1,
		} );

		// No id twice, and the new radios a group of their own.
		const all = Array.from(
			document.querySelectorAll( '[id]' ),
			( e ) => e.id
		);

		expect( new Set( all ).size ).toBe( all.length );
		expect(
			document.querySelector( '.post-4 label' ).getAttribute( 'for' )
		).toBe( document.querySelector( '.post-4 input' ).id );
		expect( document.querySelector( '.post-4 input' ).name ).not.toBe(
			'tier'
		);

		const button = document.querySelector(
			'.sugarcommerce-load-more__button'
		);

		expect( button.getAttribute( 'href' ) ).toBe(
			'http://localhost:3000/page/3/'
		);
		expect( button.textContent ).toBe( 'Load more' );
		expect( button.hasAttribute( 'aria-busy' ) ).toBe( false );

		// The last page: the end words, and the keyboard on the first that came.
		button.focus();
		await press();

		expect( ids() ).toEqual( [ '1', '2', '3', '4', '5', '6', '7' ] );
		expect(
			document.querySelector( '.sugarcommerce-load-more__end' )
				.textContent
		).toBe( 'All 7 shown' );
		expect( document.activeElement ).toBe(
			document.querySelector( '.post-6 a' )
		);
		expect( window.history.state.sugarcommerceLoadMore ).toEqual( {
			0: 2,
		} );

		document.removeEventListener( 'sugarcommerce-load-more:loaded', heard );
	} );

	it( 'leaves a click for a new tab to the browser', () => {
		const fetch = serve( {} );

		show( page( [ 1 ], '/page/2/' ) );

		let prevented = null;

		// Heard after the script, which listens on the document; jsdom
		// cannot open a tab, so the browser's part is stopped here.
		const browser = ( event ) => {
			prevented = event.defaultPrevented;
			event.preventDefault();
		};

		window.addEventListener( 'click', browser );
		document
			.querySelector( '.sugarcommerce-load-more__button' )
			.dispatchEvent(
				new window.MouseEvent( 'click', {
					bubbles: true,
					cancelable: true,
					ctrlKey: true,
				} )
			);
		window.removeEventListener( 'click', browser );

		expect( prevented ).toBe( false );
		expect( fetch ).not.toHaveBeenCalled();
	} );

	it( 'has the router draw the page where the loop is a router region', async () => {
		window.history.pushState( null, '', '/shop/?sort=new' );

		const fetch = serve( {
			'/shop/': page( [ 1, 2 ], '/shop/page/2/?sort=new', true ),
			'/shop/page/2/': page( [ 3, 4 ], '', true ),
		} );

		show( page( [ 1, 2 ], '/shop/page/2/?sort=new', true ) );
		document.querySelector( '.wp-block-query' ).dataset.wpInteractive =
			'sugarcommerce/load-more';

		// The router's region is within an interactive element.
		document.querySelector( 'main' ).dataset.wpInteractive = 'theme';

		await press();

		expect( calls ).toHaveLength( 1 );
		expect( calls[ 0 ].href ).toBe(
			'http://localhost:3000/shop/?sort=new'
		);
		expect( calls[ 0 ].options ).toMatchObject( {
			force: true,
			replace: true,
			loadingAnimation: false,
		} );

		// The page as the server drew it, fetched once, with the new items in it.
		expect( fetch.mock.calls.map( ( [ url ] ) => url ) ).toEqual( [
			'http://localhost:3000/shop/?sort=new',
			'http://localhost:3000/shop/page/2/?sort=new',
		] );
		expect( ids() ).toEqual( [ '1', '2', '3', '4' ] );

		// The router's entry keeps what was added, and the address stays.
		expect( window.history.state ).toMatchObject( {
			router: true,
			sugarcommerceLoadMore: { 0: 1 },
		} );
		expect( window.location.pathname + window.location.search ).toBe(
			'/shop/?sort=new'
		);
		expect(
			document.querySelector( '.sugarcommerce-load-more__end' )
				.textContent
		).toBe( 'All 7 shown' );
	} );
} );

describe( 'a page that cannot be had', () => {
	// The link is to a place on this page, so that following it shows here.
	const scroller = () =>
		page( [ 1, 2 ], '#page-2' ).replace(
			'data-sugarcommerce-load="more"',
			'data-sugarcommerce-load="scroll"'
		);

	const scroll = async () => {
		window.dispatchEvent( new window.Event( 'scroll' ) );
		await new Promise( ( resolve ) => setTimeout( resolve, 50 ) );
	};

	beforeEach( () => {
		window.location.hash = '';
		window.fetch = vi.fn().mockRejectedValue( new TypeError( 'offline' ) );
		show( scroller() );
	} );

	afterEach( () => {
		window.location.hash = '';
	} );

	it( 'leaves a visitor who was only scrolling where they are, and is not asked for again', async () => {
		await scroll();

		const button = document.querySelector(
			'.sugarcommerce-load-more__button'
		);

		expect( window.fetch ).toHaveBeenCalledTimes( 1 );
		expect( window.location.hash ).toBe( '' );
		expect( ids() ).toEqual( [ '1', '2' ] );
		expect( button.textContent ).toBe( 'Load more' );
		expect( button.hasAttribute( 'aria-busy' ) ).toBe( false );

		await scroll();
		expect( window.fetch ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'takes nothing from another site, nor from a file that is not a page', async () => {
		const planted = page( [ 9 ], '' );
		const answer = ( url, type ) => ( {
			ok: true,
			status: 200,
			url,
			headers: new window.Headers( { 'Content-Type': type } ),
			text: async () => planted,
		} );

		// The button names another site: not even asked.
		window.fetch = vi.fn();
		show( scroller().replace( '#page-2', 'https://elsewhere.test/2/' ) );
		await scroll();
		expect( window.fetch ).not.toHaveBeenCalled();
		expect( ids() ).toEqual( [ '1', '2' ] );

		// This site's address, answered from another, and an uploaded file.
		for ( const [ path, url, type ] of [
			[ '/away/', 'https://elsewhere.test/2/', 'text/html' ],
			[ '/a.txt', 'http://localhost:3000/a.txt', 'text/plain' ],
		] ) {
			window.fetch = vi.fn().mockResolvedValue( answer( url, type ) );
			window.history.replaceState( null, '', path );
			show( scroller().replace( '#page-2', path ) );
			await scroll();
			expect( window.fetch ).toHaveBeenCalledTimes( 1 );
			expect( ids() ).toEqual( [ '1', '2' ] );
		}

		window.history.replaceState( null, '', '/' );
	} );

	it( 'is followed as a link when the button was pressed', async () => {
		await press();

		expect( window.location.hash ).toBe( '#page-2' );
	} );
} );
