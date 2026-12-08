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
  screen, the button staying the way in for a keyboard;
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

## Tests

```bash
composer test        # PHP, against stubs and WordPress's HTML API on disk
npm run test:js      # the script in jsdom (Vitest)
npm run test:browser # Playwright, with WordPress's own Interactivity API and router
```

## Requirements

- PHP 8.3 or later
- WordPress 6.5 or later (script modules, the Interactivity API and its router)

## License

GPL-2.0-or-later
