/**
 * assets/js/rest.js in a jsdom page: the button adds the next page, a
 * reload from the first replaces the rows, the box hides at the end, the
 * status is said, a failure is said and nothing moves, only the newest
 * answer is shown, and a route that draws the whole list is put in whole.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { restList, LOADED } from '../../assets/js/rest.js';

/**
 * Answer fetches with a function of the address asked.
 *
 * @param {(url: URL) => Object|null} answer The JSON, or null for a 500.
 * @return {Function} The mock.
 */
function serve( answer ) {
	const fetch = vi.fn( async ( url ) => {
		const data = answer( new URL( url ) );

		return {
			status: data ? 200 : 500,
			json: async () => data || {},
		};
	} );

	window.fetch = fetch;

	return fetch;
}

/**
 * A block with a list, a button in a holder and a live region.
 *
 * @param {string} rows The rows drawn first.
 * @return {HTMLElement} The block.
 */
function block( rows = '<li>1</li><li>2</li>' ) {
	document.body.innerHTML = `<section data-route="/wp-json/x/v1/rows"><ol data-list>${ rows }</ol><div class="more"><button type="button">More</button></div><p role="status"></p></section>`;

	return document.querySelector( 'section' );
}

/**
 * The rows on the page, by their words.
 *
 * @return {string[]} Them.
 */
const rows = () =>
	Array.from( document.querySelectorAll( '[data-list] > li' ), ( li ) =>
		li.textContent.trim()
	);

afterEach( () => vi.restoreAllMocks() );

describe( 'restList', () => {
	it( 'adds the next page when the button is pressed, and hides the box at the end', async () => {
		const fetch = serve( ( url ) => ( {
			html: '<li>3</li><li>4</li>',
			more: false,
			total: 4,
			status: 'All 4 shown',
			asked: url.search,
		} ) );
		const root = block();
		const heard = vi.fn();

		root.addEventListener( LOADED, heard );

		const list = restList( root, {
			url: () => root.dataset.route,
			params: () => ( { sort: 'newest', stars: '' } ),
			nonce: 'n0nce',
			list: root.querySelector( '[data-list]' ),
			button: root.querySelector( 'button' ),
			box: root.querySelector( '.more' ),
			status: root.querySelector( '[role="status"]' ),
		} );

		root.querySelector( 'button' ).click();
		expect( root.getAttribute( 'aria-busy' ) ).toBe( 'true' );
		expect( root.querySelector( 'button' ).disabled ).toBe( true );
		expect( root.querySelector( '.more' ).classList ).toContain(
			'is-loading'
		);

		await vi.waitFor( () => expect( heard ).toHaveBeenCalled() );

		const url = new URL( fetch.mock.calls[ 0 ][ 0 ] );

		expect( url.pathname ).toBe( '/wp-json/x/v1/rows' );
		expect( url.searchParams.get( 'page' ) ).toBe( '2' );
		expect( url.searchParams.get( 'sort' ) ).toBe( 'newest' );
		expect( url.searchParams.has( 'stars' ) ).toBe( false );
		expect( fetch.mock.calls[ 0 ][ 1 ].headers[ 'X-WP-Nonce' ] ).toBe(
			'n0nce'
		);
		expect( rows() ).toEqual( [ '1', '2', '3', '4' ] );
		expect( root.querySelector( '.more' ).hidden ).toBe( true );
		expect( root.querySelector( '.more' ).classList ).not.toContain(
			'is-loading'
		);
		expect( root.hasAttribute( 'aria-busy' ) ).toBe( false );
		expect( root.querySelector( '[role="status"]' ).textContent ).toBe(
			'All 4 shown'
		);
		expect( heard.mock.calls[ 0 ][ 0 ].detail.append ).toBe( true );
		expect( heard.mock.calls[ 0 ][ 0 ].detail.items ).toHaveLength( 2 );
		expect( list.page() ).toBe( 2 );
	} );

	it( 'loads the first page again in place of the rows, and says what it is asked to', async () => {
		serve( () => ( { html: '<li>9</li>', more: true, total: 9 } ) );

		const root = block();
		const list = restList( root, {
			url: '/rows',
			list: root.querySelector( '[data-list]' ),
			button: root.querySelector( 'button' ),
			loading: 'Loading…',
			status: root.querySelector( '[role="status"]' ),
			say: ( answer, shown ) => `${ shown } of ${ answer.total }`,
			page: 3,
		} );

		const loading = list.load( false );

		expect( root.querySelector( 'button' ).textContent ).toBe( 'Loading…' );
		await loading;

		expect( rows() ).toEqual( [ '9' ] );
		expect( root.querySelector( 'button' ).textContent ).toBe( 'More' );
		expect( root.querySelector( 'button' ).hidden ).toBe( false );
		expect( root.querySelector( '[role="status"]' ).textContent ).toBe(
			'1 of 9'
		);
		expect( list.page() ).toBe( 1 );
	} );

	it( 'says a failure, keeps the rows and the page, and lets the button be pressed again', async () => {
		serve( () => null );

		const root = block();
		const list = restList( root, {
			url: '/rows',
			list: root.querySelector( '[data-list]' ),
			button: root.querySelector( 'button' ),
			status: root.querySelector( '[role="status"]' ),
			failed: 'That did not load.',
		} );

		const answer = await list.load( true );

		expect( answer.status ).toBe( 500 );
		expect( rows() ).toEqual( [ '1', '2' ] );
		expect( list.page() ).toBe( 1 );
		expect( root.querySelector( 'button' ).disabled ).toBe( false );
		expect( root.querySelector( '[role="status"]' ).textContent ).toBe(
			'That did not load.'
		);
	} );

	it( 'shows only the newest answer', async () => {
		const later = [];

		window.fetch = vi.fn(
			( url ) =>
				new Promise( ( resolve ) =>
					later.push( () =>
						resolve( {
							status: 200,
							json: async () => ( {
								html: `<li>${ new URL( url ).searchParams.get( 'search' ) }</li>`,
								more: false,
								total: 1,
							} ),
						} )
					)
				)
		);

		const root = block();
		let search = 'first';
		const list = restList( root, {
			url: '/rows',
			params: () => ( { search } ),
			list: root.querySelector( '[data-list]' ),
		} );

		const first = list.load( false );

		search = 'second';

		const second = list.load( false );

		later[ 1 ]();
		await second;
		later[ 0 ]();
		await first;

		expect( rows() ).toEqual( [ 'second' ] );
	} );

	it( 'puts a whole list in whole, and adds a page’s rows to the one there', async () => {
		let answer = {
			html: '<ul><li>a</li></ul><p>after</p>',
			more: true,
			total: 2,
		};

		serve( () => answer );
		document.body.innerHTML = '<div id="rows"><p>Nothing yet</p></div>';

		const holder = document.getElementById( 'rows' );
		const list = restList( document.body, {
			url: '/rows',
			list: holder,
			wrap: 'ul, ol',
		} );

		await list.load( false );
		expect( holder.innerHTML ).toBe( '<ul><li>a</li></ul><p>after</p>' );

		answer = { html: '<ul><li>b</li></ul>', more: false, total: 2 };
		await list.load( true );
		expect( holder.innerHTML ).toBe(
			'<ul><li>a</li><li>b</li></ul><p>after</p>'
		);

		answer = { html: '', more: false, total: 0 };
		await list.load( false );
		expect( holder.innerHTML ).toBe( '' );
	} );

	it( 'searches as typed, once typing pauses, from the first page', async () => {
		vi.useFakeTimers();

		const fetch = serve( ( url ) => ( {
			html: `<li>${ url.searchParams.get( 'q' ) }</li>`,
			more: false,
			total: 1,
		} ) );
		const root = block();

		root.insertAdjacentHTML( 'afterbegin', '<input type="search">' );

		const box = root.querySelector( 'input' );

		restList( root, {
			url: '/rows',
			list: root.querySelector( '[data-list]' ),
			search: box,
			searchParam: 'q',
		} );

		box.value = ' dru';
		box.dispatchEvent( new window.Event( 'input' ) );
		box.value = ' drums ';
		box.dispatchEvent( new window.Event( 'input' ) );
		await vi.advanceTimersByTimeAsync( 249 );
		expect( fetch ).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync( 1 );
		vi.useRealTimers();

		await vi.waitFor( () => expect( rows() ).toEqual( [ 'drums' ] ) );

		const url = new URL( fetch.mock.calls[ 0 ][ 0 ] );

		expect( fetch ).toHaveBeenCalledTimes( 1 );
		expect( url.searchParams.get( 'q' ) ).toBe( 'drums' );
		expect( url.searchParams.get( 'page' ) ).toBe( '1' );
	} );

	it( 'loads the next page as the button nears the screen', async () => {
		const watched = [];

		window.IntersectionObserver = class {
			constructor( callback ) {
				this.callback = callback;
			}

			observe( element ) {
				watched.push( [ element, this.callback ] );
			}
		};

		const fetch = serve( () => ( {
			html: '<li>3</li>',
			more: true,
			total: 9,
		} ) );
		const root = block();

		restList( root, {
			url: '/rows',
			list: root.querySelector( '[data-list]' ),
			button: root.querySelector( 'button' ),
			scroll: true,
		} );

		expect( watched[ 0 ][ 0 ] ).toBe( root.querySelector( 'button' ) );
		watched[ 0 ][ 1 ]( [ { isIntersecting: true } ] );
		await vi.waitFor( () => expect( rows() ).toEqual( [ '1', '2', '3' ] ) );
		expect(
			new URL( fetch.mock.calls[ 0 ][ 0 ] ).searchParams.get( 'page' )
		).toBe( '2' );

		delete window.IntersectionObserver;
	} );
} );
