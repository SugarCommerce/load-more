# SugarCommerce Load More

"Load more" and "Load as you scroll" for any Query Loop -- posts,
products, any post type -- as a setting on core's Pagination block. A
plain link to the next page without a script; with one, the next page's
items are added in place, drawn by the Interactivity API's router.

## What it does

`LoadMore::register()` adds a setting to core's Pagination block
(`core/query-pagination`) in a Query Loop: **page numbers**, as core draws
them; **a "Load more" button**; or **load as you scroll**. In the editor
it is a "Pagination style" panel, and the canvas shows the button in
place of the page numbers. On the site the block becomes one link to the
next page, styled as the theme's button (`wp-element-button`):

- it works with no script -- it is the link to the next page -- and the
  last page draws nothing;
- with the script (a script module, `assets/js/load-more.js`) a click
  fetches the next page, takes its items from the same Query Loop and adds
  them to the list; on `scroll` the same happens as the button nears the
  screen, the button staying the way in for a keyboard. When the next page
  cannot be had, a press follows the link, and scrolling stops loading and
  leaves the button;
- the list is drawn by the **Interactivity API router**: the Query Loop is
  a router region (core makes it one with "Reload full page" off; this
  makes one with it on), so blocks with directives in the new items work
  as on the first, and the router knows the list as it is on screen. A
  page where client navigation is off has the items copied in instead;
- **ids** the new items share with the page are made unique, with the
  labels, controls, `#` links and radio groups that name them;
- the **address** stays the page's own; how many pages were added is kept
  in the history entry, so a reload or Back adds them again and returns to
  where the visitor was, and a shared link opens the first page;
- a live region says how many came ("3 more loaded"), and at the end the
  button gives way to "All 24 shown", the keyboard moving to the first
  item that came.

## Installation

```bash
composer require sugarcommerce/load-more
```

## Usage

```php
use SugarCommerce\LoadMore\LoadMore;

LoadMore::register( [
	'attribute'  => 'myshopPagination',     // the block attribute the setting is saved in
	'post_types' => [ 'post', 'product' ],  // null (the default): every public type but attachments
	'labels'     => static fn( int $total ): array => [
		'button' => __( 'Load more', 'my-plugin' ),
		'end'    => _n( 'All %s shown', 'All %s shown', max( 1, $total ), 'my-plugin' ),
	],
	'with'       => [ 'my-plugin-cards' ],  // script modules enqueued beside it
] );
```

Call it before `init`; it hooks itself in once (a second call changes the
arguments). The attribute defaults to `sugarcommercePagination`, its values
`numbers`, `more` and `scroll`.

The words are `button`, `loading`, `loaded` (`%d`, how many came), `end`
(`%s`, how many in all; the callable is given that total, so a plural can
be chosen), and the editor's `panel`, `show`, `numbers`, `more`, `scroll`
and `help` -- an array, or a callable returning one. English unless given.

The post types are filtered by `sugarcommerce_load_more_post_types`
( `$types` ), and the markup by `sugarcommerce_load_more_html` ( `$html`,
`$args`: `next`, `style`, `total`, `block` ).

## In the browser

Once items are in, `sugarcommerce-load-more:loaded` bubbles from the Query
Loop to the document:

```js
document.addEventListener( 'sugarcommerce-load-more:loaded', ( event ) => {
	// event.detail: { ids, pages, next } -- the post ids added, how many
	// pages they came from, and the page after ('' at the end).
} );
```

Something that redraws a Query Loop and brings a new "Load as you scroll"
button has it watched by importing `init` from the module:

```js
import { init } from 'sugarcommerce-load-more';

document.addEventListener( 'my-plugin:redrawn', init );
```

(list `LoadMore::handle()` as the importing module's dependency). Clicks are
heard on the document, so a redrawn "Load more" button works at once.

## A list a REST route pages

A list no Query Loop draws -- reviews, an account page's orders, anything a
route of your own pages -- has its "Load more" from a second script module,
`assets/js/rest.js`, registered by `LoadMore::rest()` (its id,
`sugarcommerce-load-more-rest` unprefixed). The route draws the rows and
answers with JSON:

```json
{ "html": "<li>…</li><li>…</li>", "more": true, "total": 24, "page": 2, "status": "Showing 10 of 24" }
```

`page` and `status` are optional. The module asks for the next page when
the button is pressed (or, with `scroll`, as it nears the screen), adds its
rows, hides the button's box when there is no page after, says the status
in a live region, and shows only the newest answer, so a search typed
quickly ends on what was typed last.

```php
use SugarCommerce\LoadMore\LoadMore;

wp_register_script_module( 'my-plugin-reviews', plugins_url( 'reviews.js', __FILE__ ), [ LoadMore::rest() ] );
```

```js
// reviews.js
import { restList } from 'sugarcommerce-load-more-rest';

const root = document.querySelector( '.my-plugin-reviews' );
const sort = root.querySelector( 'select' );
const list = restList( root, {
	url: root.dataset.route,
	params: () => ( { sort: sort.value } ),
	list: root.querySelector( 'ol' ),
	button: root.querySelector( '.my-plugin-reviews__more' ),
	status: root.querySelector( '[role="status"]' ),
	failed: 'That did not load. Try again.',
} );

sort.addEventListener( 'change', () => list.load( false ) );
```

`load( true )` adds the next page and `load( false )` asks again from the
first, in place of the rows; both return the route's answer (`{ status,
data }`, status 0 when it could not be reached). `page()` says the page
reached. The options:

| Option | What it is |
| --- | --- |
| `url` | The route, or a function returning it (asked every time, so it can change) |
| `list` | Where the rows go, or a function returning it |
| `params` | A function returning what to ask for beside the page; `''` and `null` are left out |
| `nonce`, `headers` | The REST nonce for a signed-in user (or a function returning it), other headers |
| `wrap` | When the route draws the whole list -- its `<ul>`, or an empty state -- the wrapper's selector: the first page replaces what is in `list`, a page added puts its rows in the wrapper there |
| `button` | The "Load more" button |
| `box` | What is hidden when there is no page after and marked `is-loading` while one loads (the button) |
| `loading` | What the button says while a page loads (it keeps its words) |
| `scroll` | Also load as the button nears the screen; pressing it still works |
| `search`, `searchParam`, `searchDelay` | A search box: sent as `search`, the list asked again from the first page once typing pauses (250 ms) |
| `status`, `say`, `failed` | A live region; a function of the answer and how many rows show for what it says (the answer's `status`); what it says when a page cannot be had |
| `page`, `pageParam` | The page drawn with the page (1), and its parameter (`page`) |

The root gets `aria-busy` while a page loads, and
`sugarcommerce-load-more:loaded` bubbles from it once rows are in, with
`detail: { items, append, answer }` -- the rows added, whether after the
others, and the route's JSON.

## Styling

`.sugarcommerce-load-more` is the nav, `.sugarcommerce-load-more__button`
the link (a theme button), `.sugarcommerce-load-more__end` the end words,
`.is-loading` while it loads, `.is-complete` (and `.has-end`) at the end,
`[data-sugarcommerce-load="scroll"]` the scrolling kind. What makes it
work is at the weight it needs; how it looks -- centred, dimmed while
loading, the end words small and quiet in the theme's
`--wp--preset--font-size--small` -- is at `:where()`, so any rule a theme
writes wins.

`LoadMore::handle()` is the script module's id and the stylesheet's handle
(`sugarcommerce-load-more`, another for a prefixed copy) -- list it for the
Interactivity API router if your pages are swapped in place.

## Security

The button's address is markup, and somebody who may only write posts can
type markup: a link of their own in a Query Loop of their own. What comes
back from it goes into the page, so a page is taken only from this site --
the address asked and, after any redirect, the one that answered -- and
only as HTML, never an uploaded text file.

## Tests

```bash
composer test        # PHP, against stubs and WordPress's HTML API on disk
npm run test:js      # the scripts in jsdom (Vitest)
npm run test:browser # Playwright, with WordPress's own Interactivity API and router
```

## Requirements

- PHP 8.3 or later
- WordPress 6.5 or later (script modules, the Interactivity API and its router)

## License

GPL-2.0-or-later
