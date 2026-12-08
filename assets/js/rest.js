/**
 * "Load more" for a list a REST route pages: the route draws the rows, this
 * asks for the next page and adds them, or asks again from the first page
 * when what is asked for changes (a sort, a filter, a search).
 *
 * The script module `sugarcommerce-load-more-rest` (LoadMore::rest(), no
 * dependencies). A Query Loop's "Load more" is the other module's
 * (load-more.js); this one is for a list no Query Loop draws -- reviews,
 * an account page's orders -- whose route answers with JSON:
 *
 *     { html, more, total, page?, status? }
 *
 * `html` is the rows as the page draws them, `more` whether there is a
 * page after this one, `total` how many there are in all, `page` the page
 * it gave (when it can be other than the one asked for) and `status`
 * anything to say about it.
 *
 *     import { restList } from 'sugarcommerce-load-more-rest';
 *
 *     const list = restList( root, {
 *         url: () => root.dataset.route,
 *         params: () => ( { sort: sort.value } ),
 *         list: root.querySelector( '[data-list]' ),
 *         button: root.querySelector( '[data-more]' ),
 *     } );
 *
 *     sort.addEventListener( 'change', () => list.load( false ) );
 *
 * A press on the button adds the next page. Only the newest answer is
 * shown, so a search typed quickly ends on what was typed last. Once rows
 * are in, `sugarcommerce-load-more:loaded` bubbles from the root, as the
 * Query Loop's does: `detail: { items, append, answer }`.
 */

/** The DOM event fired once rows are in. */
export const LOADED = 'sugarcommerce-load-more:loaded';

/**
 * The elements a fragment of markup holds.
 *
 * @param {string} html Markup.
 * @return {DocumentFragment} It, parsed.
 */
function parse( html ) {
	const template = document.createElement( 'template' );

	template.innerHTML = html || '';

	return template.content;
}

/**
 * Ask a route for a page.
 *
 * @param {string} url     Where, with its parameters.
 * @param {string} nonce   The REST nonce; '' for none.
 * @param {Object} headers Other headers.
 * @return {Promise<{status: number, data: Object}>} What it said; status 0 when it could not be reached.
 */
async function ask( url, nonce, headers ) {
	const sent = { Accept: 'application/json', ...headers };

	if ( nonce ) {
		sent[ 'X-WP-Nonce' ] = nonce;
	}

	try {
		const response = await window.fetch( url, {
			credentials: 'same-origin',
			headers: sent,
		} );

		return {
			status: response.status,
			data: await response.json().catch( () => ( {} ) ),
		};
	} catch {
		return { status: 0, data: {} };
	}
}

/**
 * The value of an option given as a value or as a function returning one.
 *
 * @param {*} option The option.
 * @return {*} Its value.
 */
const valueOf = ( option ) =>
	'function' === typeof option ? option() : option;

/**
 * How a list is looked after: every option but `url` and `list` may be
 * left out.
 *
 * @typedef {Object} RestListOptions
 * @property {string|Function}  url           The route, or a function returning it (asked each time).
 * @property {Element|Function} list          Where the rows go, or a function returning it.
 * @property {Function}         [params]      What to ask for beside the page: name => value; '' and null are left out.
 * @property {string|Function}  [nonce]       The REST nonce, for a signed-in user.
 * @property {Object}           [headers]     Other headers to send.
 * @property {string}           [wrap]        When the route draws the whole list -- its `<ul>` and the
 *                                            rows in it, or nothing at all -- the wrapper's selector:
 *                                            the first page replaces what is in `list`, a page added
 *                                            puts the wrapper's rows in the one there.
 * @property {Element|null}     [button]      The "Load more" button: pressed, the next page.
 * @property {Element|null}     [box]         What is hidden once there is no page after, and marked
 *                                            `is-loading` while one loads: the button by default.
 * @property {string}           [loading]     What the button says while a page loads; '' keeps its words.
 * @property {boolean}          [scroll]      Load the next page as the button nears the screen too.
 * @property {Element|null}     [search]      A search box: what is typed is sent as `searchParam`, and
 *                                            the list is asked again from the first page once typing
 *                                            pauses for `searchDelay` milliseconds (250).
 * @property {string}           [searchParam] The search's parameter (`search`).
 * @property {number}           [searchDelay] How long typing pauses before it is sent.
 * @property {Element|null}     [status]      A live region the status is said in.
 * @property {Function}         [say]         The status, given the answer and how many rows show:
 *                                            the answer's `status` by default.
 * @property {string}           [failed]      What the status says when a page cannot be had.
 * @property {number}           [page]        The page drawn with the page (1).
 * @property {string}           [pageParam]   The page's parameter (`page`).
 */

/**
 * Look after a list a REST route pages.
 *
 * @param {HTMLElement}     root    The list's block: `aria-busy` while loading, the event fired from it.
 * @param {RestListOptions} options How.
 * @return {{load: (append: boolean) => Promise<{status: number, data: Object}>, page: () => number}} The list.
 */
export function restList( root, options ) {
	const {
		params = () => ( {} ),
		headers = {},
		wrap = '',
		button = null,
		loading = '',
		status = null,
		say = ( answer ) => answer.status || '',
		failed = '',
		pageParam = 'page',
		scroll = false,
		search = null,
		searchParam = 'search',
		searchDelay = 250,
	} = options;
	const box = options.box || button;
	let page = Math.max( 1, Number( options.page ) || 1 );
	let ticket = 0;
	let words = '';
	let waiting = false;

	/**
	 * Show or stop showing that a page is on its way.
	 *
	 * @param {boolean} on Whether one is.
	 */
	const busy = ( on ) => {
		if ( on === waiting ) {
			return;
		}

		waiting = on;

		if ( on ) {
			root.setAttribute( 'aria-busy', 'true' );
		} else {
			root.removeAttribute( 'aria-busy' );
		}

		box?.classList.toggle( 'is-loading', on );

		if ( ! button ) {
			return;
		}

		button.disabled = on;

		if ( ! loading ) {
			return;
		}

		if ( on ) {
			words = button.textContent;
		}

		button.textContent = on ? loading : words;
	};

	/**
	 * Put an answer's rows in.
	 *
	 * @param {Element|null} list   Where.
	 * @param {string}       html   The rows, drawn.
	 * @param {boolean}      append Whether after those there.
	 * @return {Element[]} The rows put in.
	 */
	const put = ( list, html, append ) => {
		if ( ! list ) {
			return [];
		}

		const fragment = parse( html );

		if ( ! wrap ) {
			const items = [ ...fragment.children ];

			list[ append ? 'append' : 'replaceChildren' ]( ...items );

			return items;
		}

		const there = list.querySelector( wrap );
		const items = [ ...( fragment.querySelector( wrap )?.children || [] ) ];

		if ( append && there ) {
			there.append( ...items );
		} else {
			list.replaceChildren( fragment );
		}

		return items;
	};

	/**
	 * Load a page: the next, after the rows there, or the first in their
	 * place.
	 *
	 * @param {boolean} append Whether the next.
	 * @return {Promise<{status: number, data: Object}>} The route's answer.
	 */
	const load = async ( append ) => {
		const mine = ++ticket;
		const url = new URL( valueOf( options.url ), window.location.href );
		const asked = append ? page + 1 : 1;

		const sent = { ...params(), [ pageParam ]: asked };

		if ( search ) {
			sent[ searchParam ] = search.value.trim();
		}

		Object.entries( sent ).forEach( ( [ key, value ] ) => {
			if ( '' !== value && null !== value && undefined !== value ) {
				url.searchParams.set( key, String( value ) );
			}
		} );

		busy( true );

		const answer = await ask(
			url.href,
			valueOf( options.nonce ) || '',
			headers
		);

		// A newer ask is on its way: this one is not shown.
		if ( mine !== ticket ) {
			return answer;
		}

		busy( false );

		if ( 200 !== answer.status ) {
			if ( status ) {
				status.textContent = failed;
			}

			return answer;
		}

		const data = answer.data;
		const list = valueOf( options.list );
		const items = put( list, data.html, append );

		page = Number( data.page ) || asked;

		if ( box ) {
			box.hidden = ! data.more;
		}

		if ( status ) {
			const rows = wrap ? list?.querySelector( wrap ) : list;

			status.textContent = say( data, rows ? rows.children.length : 0 );
		}

		root.dispatchEvent(
			new window.CustomEvent( LOADED, {
				bubbles: true,
				detail: { items, append, answer: data },
			} )
		);

		return answer;
	};

	button?.addEventListener( 'click', () => load( true ) );

	// As it scrolls: the next page once the button is near, while it shows
	// and nothing is loading. Pressing it still works, for a keyboard.
	if ( scroll && button && 'IntersectionObserver' in window ) {
		new window.IntersectionObserver(
			( seen ) => {
				if (
					seen.some( ( one ) => one.isIntersecting ) &&
					! waiting &&
					! box?.hidden
				) {
					load( true );
				}
			},
			{ rootMargin: '0px 0px 400px 0px' }
		).observe( button );
	}

	// Searched as typed, once typing pauses.
	let typing = 0;

	search?.addEventListener( 'input', () => {
		window.clearTimeout( typing );
		typing = window.setTimeout( () => load( false ), searchDelay );
	} );

	return { load, page: () => page };
}
