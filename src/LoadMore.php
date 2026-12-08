<?php
/**
 * "Load more" and "Load as you scroll" for a Query Loop.
 *
 * @package     SugarCommerce\LoadMore
 * @copyright   Copyright (c) 2026, ArrayPress Limited
 * @license     GPL-2.0-or-later
 * @since       1.0.0
 */

declare( strict_types=1 );

namespace SugarCommerce\LoadMore;

use SugarCommerce\Plugin\Assets;
use WP_Block;
use WP_HTML_Tag_Processor;
use WP_Query;

/**
 * A setting on core's Pagination block (`core/query-pagination`) inside a
 * Query Loop of any post type the caller allows (self::loop_types()): page
 * numbers, as core draws them; "Load more", a button that adds the next
 * page's items to the list; or "Load as you scroll", the same as the
 * button nears the screen. Once every page is in, the button gives way to
 * a quiet "All 24 shown".
 *
 *     LoadMore::register( [
 *         'attribute' => 'myshopPagination',
 *         'labels'    => static fn( int $total ): array => [ 'button' => __( 'More', 'my-plugin' ) ],
 *     ] );
 *
 * The setting is saved as a block attribute (`attribute`: `numbers`,
 * `more`, `scroll`), so a change of style keeps it. On the site the block
 * becomes one link to the next page, as a button -- a plain link without
 * JavaScript, nothing on the last page -- and the script module
 * (`assets/js/load-more.js`) loads the page in place, the address's query
 * (filters, a sort) carried as the link has it.
 *
 * The Interactivity API's router draws the items that come, so blocks with
 * directives in them work on the new items as on the first: the Query Loop
 * has to be a router region. Core makes it one when "Reload full page" is
 * off; when it is on, self::region() makes it one here, as a loop that
 * loads more never reloads the page for its next page.
 *
 * @since 1.0.0
 */
final class LoadMore {

	/**
	 * The block.
	 *
	 * @since 1.0.0
	 */
	public const string BLOCK = 'core/query-pagination';

	/**
	 * The setting's values.
	 *
	 * @since 1.0.0
	 */
	public const array STYLES = [ 'numbers', 'more', 'scroll' ];

	/**
	 * The attribute the setting is saved in unless another is named.
	 *
	 * @since 1.0.0
	 */
	public const string ATTRIBUTE = 'sugarcommercePagination';

	/**
	 * The Interactivity API namespace of a Query Loop made a router region
	 * here.
	 *
	 * @since 1.0.0
	 */
	public const string STORE = 'sugarcommerce/load-more';

	/**
	 * The DOM event fired once items are in: it bubbles from the Query
	 * Loop, `detail: { ids, pages, next }`.
	 *
	 * @since 1.0.0
	 */
	public const string EVENT = 'sugarcommerce-load-more:loaded';

	/**
	 * What register() was given, checked.
	 *
	 * @var array{attribute: string, labels: array<string, string>|callable, post_types: ?string[], with: string[]}
	 */
	private static array $args = [
		'attribute'  => self::ATTRIBUTE,
		'labels'     => [],
		'post_types' => null,
		'with'       => [],
	];

	/**
	 * Whether the hooks are in.
	 *
	 * @var bool
	 */
	private static bool $hooked = false;

	/**
	 * The Query Loops drawn with a button this request, by their id.
	 *
	 * @var array<int|string, bool>
	 */
	private static array $loops = [];

	/**
	 * Turn the setting on. Call it before `init`.
	 *
	 * @param array<string, mixed> $args {
	 *     @type string                   $attribute  The Pagination block's attribute the setting is
	 *                                                saved in. Default `sugarcommercePagination`.
	 *     @type array<string,string>|callable $labels The words, or a callable given how many items the
	 *                                                loop lists in all (0 when not known) returning
	 *                                                them: `button`, `loading`, `loaded` (`%d`: how
	 *                                                many came), `end` (`%s`: how many in all), and in
	 *                                                the editor `panel`, `show`, `numbers`, `more`,
	 *                                                `scroll`, `help`. English unless given.
	 *     @type string[]|null            $post_types The post types whose Query Loops can load more;
	 *                                                null for every public one but attachments.
	 *                                                Filtered by `sugarcommerce_load_more_post_types`.
	 *     @type string[]                 $with       Script modules of the caller's, enqueued wherever a
	 *                                                button is drawn: one that listens for
	 *                                                `sugarcommerce-load-more:loaded`.
	 * }
	 *
	 * @return void
	 * @since 1.0.0
	 */
	public static function register( array $args = [] ): void {
		self::$args = self::args( $args );

		if ( self::$hooked ) {
			return;
		}

		self::$hooked = true;

		add_filter( 'register_block_type_args', [ self::class, 'attributes' ], 10, 2 );
		add_filter( 'render_block_' . self::BLOCK, [ self::class, 'render' ], 10, 3 );
		add_filter( 'render_block_core/query', [ self::class, 'region' ], 20, 2 );
		add_action( 'init', [ self::class, 'assets' ] );
		add_action( 'enqueue_block_editor_assets', [ self::class, 'editor' ] );
	}

	/**
	 * The arguments, each one checked.
	 *
	 * @param array<string, mixed> $args What register() was given.
	 *
	 * @return array{attribute: string, labels: array<string, string>|callable, post_types: ?string[], with: string[]}
	 * @since 1.0.0
	 */
	public static function args( array $args ): array {
		$attribute = (string) ( $args['attribute'] ?? '' );
		$labels    = $args['labels'] ?? [];
		$types     = $args['post_types'] ?? null;

		return [
			'attribute'  => 1 === preg_match( '/^[A-Za-z][A-Za-z0-9_]*$/', $attribute ) ? $attribute : self::ATTRIBUTE,
			'labels'     => is_callable( $labels ) ? $labels : array_map( 'strval', array_filter( (array) $labels, 'is_scalar' ) ),
			'post_types' => null === $types ? null : array_values( array_map( 'strval', (array) $types ) ),
			'with'       => array_values( array_filter( array_map( 'strval', (array) ( $args['with'] ?? [] ) ) ) ),
		];
	}

	/**
	 * The attribute the setting is saved in.
	 *
	 * @return string
	 * @since 1.0.0
	 */
	public static function attribute(): string {
		return self::$args['attribute'];
	}

	/**
	 * The script module's id, and the stylesheet's handle, for this copy.
	 *
	 * Derived from the namespace, so two plugins each bundling a prefixed
	 * copy register two (sugarcommerce/plugin's Assets::handle()).
	 *
	 * @return string `sugarcommerce-load-more` unprefixed.
	 * @since 1.0.0
	 */
	public static function handle(): string {
		return Assets::handle( __NAMESPACE__, 'load-more' );
	}

	/**
	 * Register the module for a list a REST route pages
	 * (`assets/js/rest.js`, `restList()`), once, and say its id -- to list
	 * as a dependency of the module that imports it:
	 *
	 *     wp_register_script_module( 'my-plugin-reviews', $url, [ LoadMore::rest() ] );
	 *
	 * Safe on every request; it costs nothing until a module importing it
	 * is enqueued.
	 *
	 * @return string `sugarcommerce-load-more-rest` unprefixed.
	 * @since 1.0.0
	 */
	public static function rest(): string {
		$id  = Assets::handle( __NAMESPACE__, 'load-more-rest' );
		$url = Assets::url( __FILE__, 'js/rest.js' );

		if ( null !== $url && function_exists( 'wp_register_script_module' ) ) {
			$path = Assets::path( __FILE__, 'js/rest.js' );

			wp_register_script_module( $id, $url, [], null !== $path && is_file( $path ) ? (string) filemtime( $path ) : false );
		}

		return $id;
	}

	/**
	 * The words: the caller's over the defaults.
	 *
	 * @param int $total How many items the loop lists in all; 0 when not known.
	 *
	 * @return array<string, string>
	 * @since 1.0.0
	 */
	public static function labels( int $total = 0 ): array {
		$given = self::$args['labels'];
		$given = is_callable( $given ) ? (array) $given( $total ) : $given;

		return array_merge(
			[
				'button'  => __( 'Load more', 'sugarcommerce' ),
				'loading' => __( 'Loading…', 'sugarcommerce' ),
				/* translators: %d: how many items were just added to the list. Keep the %d. */
				'loaded'  => __( '%d more loaded', 'sugarcommerce' ),
				/* translators: %s: how many items the list holds, all of them now shown. */
				'end'     => _n( 'All %s shown', 'All %s shown', max( 1, $total ), 'sugarcommerce' ),
				'panel'   => __( 'Pagination style', 'sugarcommerce' ),
				'show'    => __( 'Show', 'sugarcommerce' ),
				'numbers' => __( 'Page numbers', 'sugarcommerce' ),
				'more'    => __( 'A “Load more” button', 'sugarcommerce' ),
				'scroll'  => __( 'Load as you scroll', 'sugarcommerce' ),
				'help'    => __( '“Load more” adds the next page under these. Without JavaScript it is a link to the next page.', 'sugarcommerce' ),
			],
			array_map( 'strval', array_filter( $given, 'is_scalar' ) )
		);
	}

	/**
	 * The attribute, on the Pagination block.
	 *
	 * @param array<string, mixed> $args The block type's arguments.
	 * @param string               $name Its name.
	 *
	 * @return array<string, mixed>
	 * @since 1.0.0
	 */
	public static function attributes( $args, $name = '' ): array {
		$args = (array) $args;

		if ( self::BLOCK !== $name ) {
			return $args;
		}

		$args['attributes'] = (array) ( $args['attributes'] ?? [] ) + [
			self::attribute() => [
				'type'    => 'string',
				'enum'    => self::STYLES,
				'default' => 'numbers',
			],
		];

		return $args;
	}

	/**
	 * The script module, enqueued only where a button is drawn, and the
	 * stylesheet, loaded with the block.
	 *
	 * @return void
	 * @since 1.0.0
	 */
	public static function assets(): void {
		$url = Assets::url( __FILE__, 'js/load-more.js' );

		if ( null !== $url && function_exists( 'wp_register_script_module' ) ) {
			wp_register_script_module(
				self::handle(),
				$url,
				[
					'@wordpress/interactivity',
					[
						'id'     => '@wordpress/interactivity-router',
						'import' => 'dynamic',
					],
				],
				self::version()
			);
		}

		wp_enqueue_block_style( self::BLOCK, self::block_style() );
	}

	/**
	 * The stylesheet's file and address, for wp_enqueue_block_style().
	 *
	 * @return array{handle: string, src: string, path: string, ver: string}
	 * @since 1.0.0
	 */
	public static function block_style(): array {
		return [
			'handle' => self::handle(),
			'src'    => (string) Assets::url( __FILE__, 'css/load-more.css' ),
			'path'   => (string) Assets::path( __FILE__, 'css/load-more.css' ),
			'ver'    => self::version(),
		];
	}

	/**
	 * The setting's editor half: the panel, and the button in the canvas.
	 *
	 * @return void
	 * @since 1.0.0
	 */
	public static function editor(): void {
		$handle = self::handle() . '-editor';

		Assets::enqueue_script( $handle, __FILE__, 'js/editor.js', [ 'wp-hooks', 'wp-compose', 'wp-element', 'wp-block-editor', 'wp-components' ], self::version() );

		wp_add_inline_script(
			$handle,
			'window.sugarcommerceLoadMore = ' . wp_json_encode( self::editor_config() ) . ';',
			'before'
		);
	}

	/**
	 * What the editor's script is given: the attribute, the post types and
	 * the words.
	 *
	 * @return array{attribute: string, postTypes: string[], labels: array<string, string>}
	 * @since 1.0.0
	 */
	public static function editor_config(): array {
		return [
			'attribute' => self::attribute(),
			'postTypes' => self::loop_types(),
			'labels'    => self::labels(),
		];
	}

	/**
	 * The post types whose Query Loops can load more: the caller's, or the
	 * public ones (posts, pages, ...) but attachments.
	 *
	 * @return string[]
	 * @since 1.0.0
	 */
	public static function loop_types(): array {
		$types = self::$args['post_types'] ?? array_values( array_diff( get_post_types( [ 'public' => true ] ), [ 'attachment' ] ) );

		/**
		 * Filters the post types whose Query Loops can load more.
		 *
		 * @since 1.0.0
		 *
		 * @param string[] $types The post types' names.
		 */
		return array_values( array_map( 'strval', (array) apply_filters( 'sugarcommerce_load_more_post_types', $types ) ) );
	}

	/**
	 * Whether a Pagination block pages through a Query Loop that can load
	 * more: one that follows the page's own query (the blog, an archive),
	 * or one of a post type of self::loop_types().
	 *
	 * @param WP_Block|null $instance The block.
	 *
	 * @return bool
	 * @since 1.0.0
	 */
	public static function pages_loop( $instance ): bool {
		$query = self::query( $instance );

		if ( ! empty( $query['inherit'] ) ) {
			return true;
		}

		return in_array( (string) ( $query['postType'] ?? 'post' ), self::loop_types(), true );
	}

	/**
	 * How many items a Query Loop lists across all its pages.
	 *
	 * @param WP_Block|null $instance The Pagination block.
	 *
	 * @return int
	 * @since 1.0.0
	 */
	public static function total( $instance ): int {
		$query = self::query( $instance );

		if ( ! empty( $query['inherit'] ) ) {
			$found    = (int) ( $GLOBALS['wp_query']->found_posts ?? 0 );
			$per_page = (int) get_query_var( 'posts_per_page' );
		} elseif ( $instance instanceof WP_Block ) {
			$vars                  = build_query_vars_from_query_block( $instance, 1 );
			$per_page              = (int) ( $vars['posts_per_page'] ?? 0 );
			$vars['fields']        = 'ids';
			$vars['no_found_rows'] = false;
			$found                 = (int) ( new WP_Query( $vars ) )->found_posts;
			$found                 = max( 0, $found - (int) ( $query['offset'] ?? 0 ) );
		} else {
			return 0;
		}

		// A loop held to so many pages shows no more than those.
		$pages = (int) ( $query['pages'] ?? 0 );

		return $pages > 0 && $per_page > 0 ? min( $found, $pages * $per_page ) : $found;
	}

	/**
	 * The block, as a "Load more" button where it is set to one.
	 *
	 * @param string               $content  The block's output.
	 * @param array<string, mixed> $block    The parsed block.
	 * @param WP_Block|null        $instance The block.
	 *
	 * @return string
	 * @since 1.0.0
	 */
	public static function render( $content, $block, $instance = null ): string {
		$content = (string) $content;
		$style   = (string) ( $block['attrs'][ self::attribute() ] ?? 'numbers' );

		if ( ! in_array( $style, [ 'more', 'scroll' ], true ) || ! self::pages_loop( $instance ) ) {
			return $content;
		}

		$next = '';
		$tags = new WP_HTML_Tag_Processor( $content );

		while ( $tags->next_tag( 'a' ) ) {
			if ( $tags->has_class( 'wp-block-query-pagination-next' ) ) {
				$next = (string) $tags->get_attribute( 'href' );
				break;
			}
		}

		// The last page: nothing more to load.
		if ( '' === $next ) {
			return '';
		}

		wp_enqueue_script_module( self::handle() );

		foreach ( self::$args['with'] as $module ) {
			wp_enqueue_script_module( $module );
		}

		$query = self::query( $instance );
		$id    = $instance instanceof WP_Block ? (int) ( $instance->context['queryId'] ?? 0 ) : 0;

		self::$loops[ $id ] = true;

		// Begun on the first page, the end can say all are shown.
		$page  = empty( $query['inherit'] ) ? self::query_page( $id ) : (int) max( 1, get_query_var( 'paged' ) );
		$total = $page <= 1 ? self::total( $instance ) : 0;
		$html  = self::markup( self::opening( $content ), $next, $style, $total );

		/**
		 * Filter a "Load more" button's markup.
		 *
		 * @param string               $html The `<nav>` and its button.
		 * @param array<string, mixed> $args `next`, `style`, `total` and the `block`.
		 *
		 * @since 1.0.0
		 */
		return (string) apply_filters(
			'sugarcommerce_load_more_html',
			$html,
			[
				'next'  => $next,
				'style' => $style,
				'total' => $total,
				'block' => $instance,
			]
		);
	}

	/**
	 * The nav: the Pagination block's own wrapper with the button and a
	 * live region in it.
	 *
	 * @param string $wrapper The block's own attributes (self::opening()).
	 * @param string $next    The next page's address.
	 * @param string $style   `more` or `scroll`.
	 * @param int    $total   How many items the loop lists in all; 0 where the list did
	 *                        not begin on its first page.
	 *
	 * @return string
	 * @since 1.0.0
	 */
	public static function markup( string $wrapper, string $next, string $style, int $total ): string {
		$labels = self::labels( $total );
		$tags   = new WP_HTML_Tag_Processor( '<nav ' . $wrapper . '>' );

		if ( ! $tags->next_tag() ) {
			$tags = new WP_HTML_Tag_Processor( '<nav class="wp-block-query-pagination">' );
			$tags->next_tag();
		}

		$tags->add_class( 'sugarcommerce-load-more' );
		$tags->set_attribute( 'data-sugarcommerce-load', 'scroll' === $style ? 'scroll' : 'more' );
		$tags->set_attribute( 'data-label-loading', $labels['loading'] );
		$tags->set_attribute( 'data-label-loaded', $labels['loaded'] );

		if ( $total > 0 ) {
			$tags->set_attribute( 'data-label-end', sprintf( $labels['end'], number_format_i18n( $total ) ) );
		}

		return sprintf(
			'%1$s<a class="wp-block-query-pagination-next wp-element-button sugarcommerce-load-more__button" href="%2$s">%3$s</a><span class="sugarcommerce-load-more__status screen-reader-text" role="status" aria-live="polite"></span></nav>',
			$tags->get_updated_html(),
			esc_url( $next ),
			esc_html( $labels['button'] )
		);
	}

	/**
	 * The Pagination block's own wrapper -- its classes, spacing and label
	 * -- as the attributes of its opening `<nav>`, for the button's.
	 *
	 * @param string $content The block's output.
	 *
	 * @return string Its attributes, as WordPress escaped them.
	 * @since 1.0.0
	 */
	public static function opening( string $content ): string {
		return preg_match( '#^\s*<nav\b([^>]*)>#', $content, $match ) ? trim( $match[1] ) : 'class="wp-block-query-pagination"';
	}

	/**
	 * A Query Loop with a button, made a router region where core has not
	 * made it one ("Reload full page" on), so the router can draw the
	 * items that come (assets/js/load-more.js).
	 *
	 * @param string               $content The Query Loop's output.
	 * @param array<string, mixed> $block   The parsed block.
	 *
	 * @return string
	 * @since 1.0.0
	 */
	public static function region( $content, $block = [] ): string {
		$content = (string) $content;
		$id      = (int) ( $block['attrs']['queryId'] ?? 0 );

		if ( empty( self::$loops[ $id ] ) || ! str_contains( $content, 'sugarcommerce-load-more' ) ) {
			return $content;
		}

		$tags = new WP_HTML_Tag_Processor( $content );

		if ( ! $tags->next_tag() || null !== $tags->get_attribute( 'data-wp-router-region' ) ) {
			return $content;
		}

		if ( null === $tags->get_attribute( 'data-wp-interactive' ) ) {
			$tags->set_attribute( 'data-wp-interactive', self::STORE );
		}

		$tags->set_attribute( 'data-wp-router-region', 'sugarcommerce-load-more-' . $id );

		return $tags->get_updated_html();
	}

	/**
	 * Forget the Query Loops drawn, as a new request would. For tests.
	 *
	 * @return void
	 * @since 1.0.0
	 */
	public static function forget(): void {
		self::$loops = [];
	}

	/**
	 * A block's Query Loop query, from its context.
	 *
	 * @param WP_Block|null $instance The block.
	 *
	 * @return array<string, mixed>
	 * @since 1.0.0
	 */
	private static function query( $instance ): array {
		return $instance instanceof WP_Block ? (array) ( $instance->context['query'] ?? [] ) : [];
	}

	/**
	 * Which page a Query Loop of its own is showing, as core reads it:
	 * `query-{id}-page` in the address.
	 *
	 * @param int $id The loop's `queryId`.
	 *
	 * @return int 1 or more.
	 * @since 1.0.0
	 */
	private static function query_page( int $id ): int {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- A page number from a link, read as core reads it; only digits count.
		$value = isset( $_GET[ 'query-' . $id . '-page' ] ) && is_string( $_GET[ 'query-' . $id . '-page' ] ) ? trim( wp_unslash( $_GET[ 'query-' . $id . '-page' ] ) ) : '';

		return max( 1, ctype_digit( $value ) ? (int) $value : 0 );
	}

	/**
	 * The files' version: the script's modification time.
	 *
	 * @return string
	 * @since 1.0.0
	 */
	private static function version(): string {
		$path = Assets::path( __FILE__, 'js/load-more.js' );

		return null !== $path && is_file( $path ) ? (string) filemtime( $path ) : '1.0.0';
	}
}
