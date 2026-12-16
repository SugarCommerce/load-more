/**
 * "Load more" and "Load as you scroll" for a Query Loop -- of posts,
 * products or any post type (SugarCommerce\LoadMore\LoadMore).
 *
 * The button is the link to the next page. This fetches that page, takes
 * its items from the same Query Loop -- matched by its place on the page,
 * as both pages come from the same template -- and adds them to the list.
 * The button then points at the page after, or at the end gives way to
 * the nav's `data-label-end` words ("All 24 shown"), or to nothing. On
 * `scroll` it does the same as the button nears the screen, and the
 * button stays as the way in for a keyboard or a stalled observer.
 *
 * Blocks with Interactivity API directives in the items work on the new
 * ones because the router draws them. The Query Loop is a router region --
 * core makes it one when "Reload full page" is off, and LoadMore::region()
 * otherwise -- so the page as the server drew it is fetched once, the new
 * items are put in its list, and the router draws that (`navigate()` with
 * the markup, in place of this entry): the router knows the grid as it is
 * now, so a later redraw and Back show it truly, and nothing on the page
 * is copied in behind its back. A page where client navigation is off
 * (core's `clientNavigationDisabled`: a block whose script cannot be drawn
 * again) has the items copied into the list instead.
 *
 * Ids the new items share with the page (two pages' choosers, each
 * `chooser-6`) are made unique on the way in, with the labels, controls
 * and radio groups that name them.
 *
 * The address stays the page's own: `/page/2/` alone would show only page
 * two on a reload. How many pages were added is kept in the history entry
 * instead (`sugarcommerceLoadMore`, with the scroll position), so a reload,
 * or Back to this page, adds them again and puts the visitor where they
 * were; a shared link opens the first page, as a link should.
 *
 * Once items are in, `sugarcommerce-load-more:loaded` bubbles from the
 * Query Loop to the document, `detail: { ids, pages, next }` (the post ids
 * added, how many pages they came from, the page after or ''), for
 * whatever sets itself up on the items. Clicks are heard on the document,
 * so a button a redraw brings works at once; `init()`, exported, watches
 * the "Load as you scroll" buttons a redraw brought.
 */
import { getConfig } from '@wordpress/interactivity';

const MARGIN = 600;
const STATE = 'sugarcommerceLoadMore';
const SCROLL = 'sugarcommerceLoadMoreScroll';
const EVENT = 'sugarcommerce-load-more:loaded';
const NAV = '.sugarcommerce-load-more';
const BUTTON = '.sugarcommerce-load-more__button';
const LIST = '.wp-block-post-template';
const SCROLLING = `${ NAV }[data-sugarcommerce-load="scroll"] ${ BUTTON }`;

// The attributes that name other elements by id, as a list of ids.
const REFERENCES = [
	'for',
	'aria-controls',
	'aria-labelledby',
	'aria-describedby',
	'aria-owns',
	'aria-activedescendant',
	'aria-details',
	'aria-errormessage',
	'aria-flowto',
	'headers',
	'list',
	'form',
	'popovertarget',
	'commandfor',
	'anchor',
];

// The pages drawn here, by path and query: the markup the router drew.
const drawn = new Map();

// The Query Loops loading now, by their place on the page.
const busy = new Set();

// The Query Loops whose next page could not be had while scrolling, by the
// page's address and their place on it: theirs wait for the button.
const stalled = new Set();

// The buttons watched as the screen nears them.
const watched = new WeakSet();

// Whether a reload's pages are being added again.
let restoring = false;

/**
 * Keep something in this page's history entry, beside what is there.
 *
 * @param {Object} patch What to keep.
 */
function remember( patch ) {
	try {
		window.history.replaceState(
			Object.assign( {}, window.history.state || {}, patch ),
			''
		);
	} catch {
		// A history that will not take it: a reload shows page one.
	}
}

/**
 * What this page's history entry says was added, by Query Loop.
 *
 * @return {Object} Pages added, by the loop's place on the page.
 */
function loaded() {
	const state = window.history.state;

	return ( state && state[ STATE ] ) || {};
}

let scrollTimer = 0;

window.addEventListener(
	'scroll',
	() => {
		if ( ! Object.keys( loaded() ).length ) {
			return;
		}

		window.clearTimeout( scrollTimer );
		scrollTimer = window.setTimeout( () => {
			remember( { [ SCROLL ]: window.scrollY } );
		}, 200 );
	},
	{ passive: true }
);

/**
 * A grid item's post id, from core's `post-{id}` class.
 *
 * @param {Element} item The item.
 * @return {string} The id, or ''.
 */
function postId( item ) {
	const match = /(?:^|\s)post-(\d+)(?:\s|$)/.exec( item.className );

	return match ? match[ 1 ] : '';
}

/**
 * A page's Query Loops, in order.
 *
 * @param {Document} [doc] The page.
 * @return {Element[]} Them.
 */
function queries( doc = document ) {
	return Array.from( doc.querySelectorAll( '.wp-block-query' ) );
}

/**
 * A page's path and query: the router's name for it.
 *
 * @param {string} [url] The address.
 * @return {string} The path and query.
 */
function address( url = window.location.href ) {
	const parsed = new URL( url, window.location.href );

	return parsed.pathname + parsed.search;
}

/**
 * Fetch a page's markup: one of this site's own pages, or it throws.
 *
 * @param {string} url The address.
 * @return {Promise<string>} The markup.
 */
async function fetchPage( url ) {
	const here = window.location.origin;

	// Only this site's own pages: what comes back goes into this one, and
	// the button's address is markup an author can write.
	if ( new URL( url, window.location.href ).origin !== here ) {
		throw new Error( 'origin' );
	}

	const response = await window.fetch( url, {
		credentials: 'same-origin',
		headers: { Accept: 'text/html' },
	} );

	// A page, not an uploaded text file, and not somewhere else's after a
	// redirect.
	if (
		! response.ok ||
		new URL( response.url ).origin !== here ||
		! /^text\/html/i.test( response.headers.get( 'content-type' ) || '' )
	) {
		throw new Error( String( response.status ) );
	}

	return response.text();
}

/**
 * Markup as a document.
 *
 * @param {string} html The markup.
 * @return {Document} The document.
 */
function parse( html ) {
	return new window.DOMParser().parseFromString( html, 'text/html' );
}

/**
 * Put words on the button, in its own text node: the one the router
 * knows, so it is not left holding a node that has gone.
 *
 * @param {Element} button The button.
 * @param {string}  text   The words.
 */
function say( button, text ) {
	const node = Array.from( button.childNodes ).find(
		( child ) => 3 === child.nodeType && child.data.trim()
	);

	if ( node ) {
		node.data = text;
	} else {
		button.textContent = text;
	}
}

/**
 * Whether the router draws this Query Loop: it is in a router region and
 * client navigation is not off.
 *
 * @param {Element} query The Query Loop.
 * @return {boolean} Whether it does.
 */
function routed( query ) {
	const region = query.closest( '[data-wp-router-region]' );

	return (
		Boolean( region && region.closest( '[data-wp-interactive]' ) ) &&
		! getConfig( 'core/router' )?.clientNavigationDisabled
	);
}

/**
 * Whether a page says client navigation is off.
 *
 * @param {Document} doc The page.
 * @return {boolean} Whether it does.
 */
function disabled( doc ) {
	try {
		const data = JSON.parse(
			doc.getElementById(
				'wp-script-module-data-@wordpress/interactivity'
			)?.textContent || '{}'
		);

		return Boolean(
			data?.config?.[ 'core/router' ]?.clientNavigationDisabled
		);
	} catch {
		return false;
	}
}

/**
 * Make an item's ids unique on the page it is going into, and what names
 * them with it: labels, controls, `#` links, and its radio groups, which
 * would otherwise be one group with the page's.
 *
 * @param {Element}     item  The item, in the page's document.
 * @param {Set<string>} taken The page's ids, added to as they are used.
 * @param {Set<string>} names The page's radio groups, added to likewise.
 */
function reid( item, taken, names ) {
	const elements = [ item, ...item.querySelectorAll( '*' ) ];
	const renamed = new Map();
	const unique = ( value, used ) => {
		let n = 2;

		while ( used.has( `${ value }-${ n }` ) ) {
			n++;
		}

		used.add( `${ value }-${ n }` );

		return `${ value }-${ n }`;
	};

	elements.forEach( ( element ) => {
		if ( ! element.id ) {
			return;
		}

		if ( taken.has( element.id ) ) {
			const id = unique( element.id, taken );

			renamed.set( element.id, id );
			element.id = id;
		} else {
			taken.add( element.id );
		}
	} );

	if ( renamed.size ) {
		elements.forEach( ( element ) => {
			REFERENCES.forEach( ( name ) => {
				const value = element.getAttribute( name );

				if ( value ) {
					element.setAttribute(
						name,
						value
							.split( /\s+/ )
							.map( ( id ) => renamed.get( id ) || id )
							.join( ' ' )
					);
				}
			} );

			const href = element.getAttribute( 'href' );

			if (
				href &&
				href.startsWith( '#' ) &&
				renamed.has( href.slice( 1 ) )
			) {
				element.setAttribute(
					'href',
					'#' + renamed.get( href.slice( 1 ) )
				);
			}
		} );
	}

	const groups = new Map();

	item.querySelectorAll( 'input[type="radio"][name]' ).forEach( ( radio ) => {
		if ( ! groups.has( radio.name ) ) {
			groups.set(
				radio.name,
				names.has( radio.name )
					? unique( radio.name, names )
					: radio.name
			);
		}

		radio.name = groups.get( radio.name );
	} );

	groups.forEach( ( name ) => names.add( name ) );
}

/**
 * Bring a page's stylesheets and script modules that another has not
 * into it: what the new items need, which the router loads with it.
 *
 * @param {Document} doc  The page the items go into.
 * @param {Document} from The page they came from.
 */
function adopt( doc, from ) {
	const have = new Set(
		Array.from(
			doc.querySelectorAll(
				'style[id], link[rel="stylesheet"][id], script[type="module"][id]'
			),
			( element ) => element.id
		)
	);

	from.querySelectorAll(
		'style[id], link[rel="stylesheet"][id], script[type="module"][src][id]'
	).forEach( ( element ) => {
		if ( ! have.has( element.id ) ) {
			have.add( element.id );
			( from.head.contains( element ) ? doc.head : doc.body ).append(
				doc.importNode( element, true )
			);
		}
	} );
}

/**
 * Add the next pages' items to a Query Loop's list.
 *
 * @param {Document} doc   The page: this one, or one for the router.
 * @param {number}   index The Query Loop's place on the page.
 * @param {string}   href  The next page's address.
 * @param {number}   count How many pages.
 * @return {Promise<{ids: string[], pages: number, next: string}>} The
 *         post ids added, how many pages they came from, and the page
 *         after, or '' at the end.
 */
async function gather( doc, index, href, count ) {
	const list = queries( doc )[ index ]?.querySelector( LIST );

	if ( ! list ) {
		throw new Error( 'list' );
	}

	const seen = new Set( Array.from( list.children, postId ) );
	const taken = new Set(
		Array.from( doc.querySelectorAll( '[id]' ), ( element ) => element.id )
	);
	const names = new Set(
		Array.from(
			doc.querySelectorAll( 'input[type="radio"][name]' ),
			( radio ) => radio.name
		)
	);
	const ids = [];
	let pages = 0;
	let next = href;

	while ( next && pages < count ) {
		const page = parse( await fetchPage( next ) );
		const other = queries( page )[ index ];
		const items = other ? other.querySelectorAll( `${ LIST } > li` ) : [];
		let added = 0;

		pages++;

		items.forEach( ( item ) => {
			const id = postId( item );

			if ( id && seen.has( id ) ) {
				return;
			}

			seen.add( id );

			const copy = doc.importNode( item, true );

			reid( copy, taken, names );
			list.append( copy );
			ids.push( id );
			added++;
		} );

		if ( doc !== document ) {
			adopt( doc, page );
		}

		const link = other?.querySelector( BUTTON )?.getAttribute( 'href' );

		next = added && link ? new URL( link, next ).href : '';
	}

	return { ids, pages, next };
}

/**
 * Bring a nav up to date: the button to the page after, or at the end
 * the end words in its place, or nothing; the status says how many came.
 *
 * @param {Element} nav   The nav.
 * @param {string}  next  The page after, or ''.
 * @param {number}  added How many items came.
 */
function settle( nav, next, added ) {
	const button = nav.querySelector( BUTTON );
	const status = nav.querySelector( '.sugarcommerce-load-more__status' );

	if ( status ) {
		const words = (
			nav.getAttribute( 'data-label-loaded' ) || '%d'
		).replace( '%d', added );

		// Said again even when it is the same, so it is heard again: a
		// live region only speaks when its text changes.
		const live = queries()
			.map( ( query ) => query.querySelector( NAV ) )
			.find( Boolean )
			?.querySelector( '.sugarcommerce-load-more__status' )?.textContent;

		status.textContent = live === words ? `${ words }.` : words;
	}

	if ( ! button ) {
		return;
	}

	if ( next ) {
		button.setAttribute( 'href', next );
		return;
	}

	const end = nav.getAttribute( 'data-label-end' );

	if ( end ) {
		const words = nav.ownerDocument.createElement( 'p' );

		words.className = 'sugarcommerce-load-more__end';
		words.textContent = end;
		button.replaceWith( words );
		nav.classList.add( 'has-end' );
	} else {
		button.remove();
	}

	nav.classList.add( 'is-complete' );
}

/**
 * The page as the server drew it, with what was added here since: kept
 * from the last time, while the grid on screen is still that one, or
 * fetched.
 *
 * @param {number} index The Query Loop's place on the page.
 * @return {Promise<string>} The markup.
 */
async function current( index ) {
	const kept = drawn.get( address() );
	const shown = Array.from(
		queries()[ index ]?.querySelectorAll( `${ LIST } > li` ) || [],
		postId
	).join();

	if ( kept ) {
		const list = queries( parse( kept ) )[ index ]?.querySelectorAll(
			`${ LIST } > li`
		);

		if ( Array.from( list || [], postId ).join() === shown ) {
			return kept;
		}
	}

	return fetchPage( window.location.href );
}

/**
 * Add the next pages through the router: into the page as the server
 * drew it, which it then draws in place of this entry.
 *
 * @param {number} index The Query Loop's place on the page.
 * @param {number} count How many pages.
 * @return {Promise<?Object>} What `gather()` says, or null when another
 *         navigation took the page first.
 */
async function viaRouter( index, count ) {
	const [ html, router ] = await Promise.all( [
		current( index ),
		import( '@wordpress/interactivity-router' ),
	] );
	const doc = parse( html );
	const nav = queries( doc )[ index ]?.querySelector( NAV );
	const href = nav?.querySelector( BUTTON )?.getAttribute( 'href' );

	if ( ! nav || ! href || disabled( doc ) ) {
		throw new Error( 'page' );
	}

	const result = await gather(
		doc,
		index,
		new URL( href, window.location.href ).href,
		count
	);

	settle( nav, result.next, result.ids.length );

	const markup = '<!DOCTYPE html>' + doc.documentElement.outerHTML;
	const here = window.location.href;
	const kept = window.history.state || {};

	await router.actions.navigate( here.split( '#' )[ 0 ], {
		html: markup,
		force: true,
		replace: true,
		loadingAnimation: false,
		screenReaderAnnouncement: false,
	} );

	const list = queries()[ index ]?.querySelector( LIST );

	if (
		result.ids.length &&
		! list?.querySelector( `:scope > .post-${ result.ids[ 0 ] }` )
	) {
		return null;
	}

	// The router's entry, with what was kept in it, and the address as it
	// was (its #hash too).
	window.history.replaceState(
		Object.assign( {}, kept, window.history.state || {} ),
		'',
		here
	);
	drawn.set( address(), markup );

	return result;
}

/**
 * Add the next pages by copying their items in: where the router cannot
 * draw the page.
 *
 * @param {number} index The Query Loop's place on the page.
 * @param {number} count How many pages.
 * @return {Promise<Object>} What `gather()` says.
 */
async function inPlace( index, count ) {
	const nav = queries()[ index ].querySelector( NAV );
	const result = await gather(
		document,
		index,
		nav.querySelector( BUTTON ).href,
		count
	);

	settle( nav, result.next, result.ids.length );

	return result;
}

/**
 * Whether a button is near enough the screen to load.
 *
 * @param {?Element} button The button.
 * @return {boolean} Whether it is.
 */
function near( button ) {
	return Boolean(
		button &&
		button.isConnected &&
		button.getBoundingClientRect().top < window.innerHeight + MARGIN
	);
}

/**
 * Load the next pages into a Query Loop's grid.
 *
 * @param {number}  index   The Query Loop's place on the page.
 * @param {number}  [count] How many pages.
 * @param {boolean} [asked] Whether the button was pressed for it.
 * @return {Promise<boolean>} Whether there are more.
 */
async function more( index, count = 1, asked = false ) {
	const query = queries()[ index ];
	const nav = query?.querySelector( NAV );
	const button = nav?.querySelector( BUTTON );

	if ( busy.has( index ) || ! button || ! query.querySelector( LIST ) ) {
		return false;
	}

	const place = `${ address() } ${ index }`;

	if ( ! asked && stalled.has( place ) ) {
		return false;
	}

	busy.add( index );

	const url = button.href;
	const label = button.textContent;
	const focused = button.ownerDocument.activeElement === button;

	nav.classList.add( 'is-loading' );
	button.setAttribute( 'aria-busy', 'true' );
	say( button, nav.getAttribute( 'data-label-loading' ) || label );

	let result = null;

	try {
		result = routed( query )
			? await viaRouter( index, count )
			: await inPlace( index, count );
	} catch {
		// Pressed: the plain link, then. Loaded by scrolling, or on the way
		// Back, the visitor asked for nothing: they stay where they are,
		// with the button to press.
		if ( asked ) {
			window.location.href = url;
		} else {
			stalled.add( place );
		}

		return false;
	} finally {
		busy.delete( index );

		const now = queries()[ index ]?.querySelector( NAV );
		const again = now?.querySelector( BUTTON );

		now?.classList.remove( 'is-loading' );

		if ( again ) {
			again.removeAttribute( 'aria-busy' );
			say( again, label );
		}
	}

	if ( ! result ) {
		return false;
	}

	stalled.delete( place );

	// How many pages this loop has added, for a reload or Back to add them
	// again; the address stays this page's.
	remember( {
		[ STATE ]: Object.assign( {}, loaded(), {
			[ index ]: ( loaded()[ index ] || 0 ) + result.pages,
		} ),
	} );

	const after = queries()[ index ];
	const left = after?.querySelector( BUTTON );

	// A button the router drew in place of the one watched.
	init();

	// The list has new items: what sets itself up on them can.
	( after || document ).dispatchEvent(
		new window.CustomEvent( EVENT, {
			bubbles: true,
			detail: { ids: result.ids, pages: result.pages, next: result.next },
		} )
	);

	// The button gone with the end: the keyboard goes to the first item
	// that came, not to the top of the page.
	if ( focused && ! left && result.ids.length ) {
		after
			.querySelector( `${ LIST } > .post-${ result.ids[ 0 ] } a[href]` )
			?.focus( { preventScroll: true } );
	}

	// The observer only fires on a change: keep going while the button is
	// still near the screen.
	if (
		'scroll' === nav.getAttribute( 'data-sugarcommerce-load' ) &&
		near( left ) &&
		! restoring
	) {
		window.requestAnimationFrame( () => more( index ) );
	}

	return Boolean( result.next );
}

const observer =
	'IntersectionObserver' in window
		? new window.IntersectionObserver(
				( entries ) => {
					entries.forEach( ( entry ) => {
						// Near, or scrolled past in one flick.
						if (
							restoring ||
							! (
								entry.isIntersecting ||
								entry.boundingClientRect.bottom < 0
							)
						) {
							return;
						}

						const query = entry.target.closest( '.wp-block-query' );

						if ( entry.target.isConnected && query ) {
							more( queries().indexOf( query ) );
						} else {
							observer.unobserve( entry.target );
						}
					} );
				},
				{ rootMargin: '0px 0px ' + MARGIN + 'px 0px' }
			)
		: null;

// A flick past the button, which the observer misses -- from below the
// screen to above it in one frame, never near -- is caught here.
let checking = false;

window.addEventListener(
	'scroll',
	() => {
		if ( checking || restoring ) {
			return;
		}

		checking = true;
		window.requestAnimationFrame( () => {
			checking = false;
			document.querySelectorAll( SCROLLING ).forEach( ( button ) => {
				if ( near( button ) ) {
					more(
						queries().indexOf( button.closest( '.wp-block-query' ) )
					);
				}
			} );
		} );
	},
	{ passive: true }
);

// A button: the next page in place, unless asked for in a new tab.
document.addEventListener( 'click', ( event ) => {
	const button = event.target.closest?.( BUTTON );
	const query = button?.closest( '.wp-block-query' );

	if (
		! query ||
		! window.fetch ||
		event.defaultPrevented ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey ||
		event.button > 0
	) {
		return;
	}

	event.preventDefault();
	more( queries().indexOf( query ), 1, true );
} );

/**
 * Watch every "Load as you scroll" button not watched yet: call it after
 * something redraws a Query Loop.
 */
export function init() {
	if ( ! observer ) {
		return;
	}

	document.querySelectorAll( SCROLLING ).forEach( ( button ) => {
		if ( ! watched.has( button ) ) {
			watched.add( button );
			observer.observe( button );
		}
	} );
}

/**
 * A reload, or Back to this page from another: add again the pages added
 * before, then go back to where the visitor was.
 */
async function restore() {
	const pages = loaded();
	const indexes = Object.keys( pages ).filter(
		( index ) => pages[ index ] > 0
	);

	if ( ! indexes.length ) {
		return;
	}

	const y = ( window.history.state || {} )[ SCROLL ];

	restoring = true;

	if ( 'scrollRestoration' in window.history ) {
		window.history.scrollRestoration = 'manual';
	}

	// Counted again as they load.
	remember( { [ STATE ]: {} } );

	for ( const index of indexes ) {
		await more( Number( index ), pages[ index ] );
	}

	restoring = false;

	if ( 'number' === typeof y ) {
		window.scrollTo( 0, y );
	}
}

init();
restore();

export { postId, reid, settle };
