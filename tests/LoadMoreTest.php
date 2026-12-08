<?php
/**
 * A Query Loop's Pagination block as "Load more".
 *
 * @package SugarCommerce\LoadMore
 */

declare( strict_types=1 );

namespace SugarCommerce\LoadMore\Tests;

use PHPUnit\Framework\TestCase;
use SugarCommerce\LoadMore\LoadMore;
use WP_Block;

/**
 * The setting is the caller's attribute on the Pagination block; set to
 * "Load more" or "Load as you scroll" the block is one link to the next
 * page, as a button, in the caller's words, with the script and the
 * caller's modules enqueued; the last page has none; a loop with a button
 * is made a router region where core has not made it one.
 */
final class LoadMoreTest extends TestCase {

	private const string PAGES = '<nav class="wp-block-query-pagination is-layout-flex" aria-label="Pagination"><a href="/page/1/" class="wp-block-query-pagination-previous">Previous</a><a href="/page/3/" class="wp-block-query-pagination-next">Next</a></nav>';

	protected function setUp(): void {
		load_more_reset();
		LoadMore::register( [] );
		LoadMore::forget();
	}

	private function needs_html_api(): void {
		if ( ! class_exists( 'WP_HTML_Tag_Processor' ) ) {
			$this->markTestSkipped( 'No WordPress on disk to read the HTML API from.' );
		}
	}

	/**
	 * A Pagination block in a Query Loop.
	 *
	 * @param array<string, mixed> $query The loop's query.
	 * @param int                  $id    Its `queryId`.
	 */
	private function block( array $query = [ 'postType' => 'post' ], int $id = 3 ): WP_Block {
		return new WP_Block(
			[
				'query'   => $query,
				'queryId' => $id,
			]
		);
	}

	public function test_the_block_is_one_link_to_the_next_page(): void {
		$this->needs_html_api();

		LoadMore::register( [ 'with' => [ 'my-cards' ] ] );

		$html = LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'more' ] ], $this->block() );

		$this->assertStringStartsWith( '<nav data-label-loaded="%d more loaded" data-label-loading="Loading…" data-sugarcommerce-load="more" class="wp-block-query-pagination is-layout-flex sugarcommerce-load-more" aria-label="Pagination">', $html );
		$this->assertStringContainsString( '<a class="wp-block-query-pagination-next wp-element-button sugarcommerce-load-more__button" href="/page/3/">Load more</a>', $html );
		$this->assertStringContainsString( '<span class="sugarcommerce-load-more__status screen-reader-text" role="status" aria-live="polite"></span></nav>', $html );
		$this->assertStringNotContainsString( 'Previous', $html );
		$this->assertSame( [ 'module:' . LoadMore::handle(), 'module:my-cards' ], $GLOBALS['load_more_wp']['enqueued'] );

		$scroll = LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'scroll' ] ], $this->block() );

		$this->assertStringContainsString( 'data-sugarcommerce-load="scroll"', $scroll );
	}

	public function test_page_numbers_another_loop_and_the_last_page(): void {
		$this->needs_html_api();

		$this->assertSame( self::PAGES, LoadMore::render( self::PAGES, [ 'attrs' => [] ], $this->block() ) );
		$this->assertSame( self::PAGES, LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'numbers' ] ], $this->block() ) );
		$this->assertSame( self::PAGES, LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'more' ] ], $this->block( [ 'postType' => 'attachment' ] ) ) );
		$this->assertSame( [], $GLOBALS['load_more_wp']['enqueued'] );

		// The last page: no Next, nothing to load.
		$last = '<nav class="wp-block-query-pagination"><a href="/page/2/" class="wp-block-query-pagination-previous">Previous</a></nav>';

		$this->assertSame( '', LoadMore::render( $last, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'more' ] ], $this->block() ) );
	}

	public function test_the_setting_is_the_callers_attribute(): void {
		$this->needs_html_api();

		LoadMore::register( [ 'attribute' => 'myshopPagination' ] );

		$args = LoadMore::attributes( [ 'attributes' => [ 'own' => [ 'type' => 'string' ] ] ], LoadMore::BLOCK );

		$this->assertSame( [ 'own', 'myshopPagination' ], array_keys( $args['attributes'] ) );
		$this->assertSame( 'numbers', $args['attributes']['myshopPagination']['default'] );
		$this->assertSame( LoadMore::STYLES, $args['attributes']['myshopPagination']['enum'] );
		$this->assertSame( [ 'title' => 'x' ], LoadMore::attributes( [ 'title' => 'x' ], 'core/query' ) );

		$this->assertSame( self::PAGES, LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'more' ] ], $this->block() ) );
		$this->assertStringContainsString( 'sugarcommerce-load-more__button', LoadMore::render( self::PAGES, [ 'attrs' => [ 'myshopPagination' => 'more' ] ], $this->block() ) );

		// A name that could not be an attribute is not one.
		$this->assertSame( LoadMore::ATTRIBUTE, LoadMore::args( [ 'attribute' => 'my-shop pagination' ] )['attribute'] );
	}

	public function test_the_words_are_the_callers_and_the_end_says_how_many(): void {
		$this->needs_html_api();

		$GLOBALS['load_more_wp']['found'] = 1234;

		LoadMore::register(
			[
				'labels' => static fn( int $total ): array => [
					'button' => 'Show more beats',
					'end'    => 1 === $total ? 'The one beat' : 'All %s beats',
				],
			]
		);

		$html = LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'more' ] ], $this->block( [ 'postType' => 'post', 'perPage' => 12 ] ) );

		$this->assertStringContainsString( '>Show more beats</a>', $html );
		$this->assertStringContainsString( 'data-label-end="All 1,234 beats"', $html );
		$this->assertStringContainsString( 'data-label-loading="Loading…"', $html );
		$this->assertSame( 'ids', $GLOBALS['load_more_wp']['queried'][0]['fields'] );
		$this->assertFalse( $GLOBALS['load_more_wp']['queried'][0]['no_found_rows'] );

		// A list begun on a later page cannot say all are shown.
		$_GET['query-3-page'] = '2';

		$this->assertStringNotContainsString( 'data-label-end', LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'more' ] ], $this->block() ) );

		LoadMore::register( [ 'labels' => [ 'button' => 'More', 'loaded' => 7 ] ] );

		$this->assertSame( 'More', LoadMore::labels()['button'] );
		$this->assertSame( '7', LoadMore::labels()['loaded'] );
		$this->assertSame( 'Page numbers', LoadMore::labels()['numbers'] );
	}

	public function test_the_total_follows_the_page_or_the_loop_and_its_page_limit(): void {
		$GLOBALS['wp_query']                       = (object) [ 'found_posts' => 40 ];
		$GLOBALS['load_more_wp']['vars']['posts_per_page'] = 12;

		$this->assertSame( 40, LoadMore::total( $this->block( [ 'inherit' => true ] ) ) );
		$this->assertSame( 24, LoadMore::total( $this->block( [ 'inherit' => true, 'pages' => 2 ] ) ) );

		$GLOBALS['load_more_wp']['found'] = 9;

		$this->assertSame( 7, LoadMore::total( $this->block( [ 'postType' => 'post', 'offset' => 2 ] ) ) );
		$this->assertSame( 0, LoadMore::total( null ) );
	}

	public function test_the_loops_that_can_load_more(): void {
		$this->assertSame( [ 'post', 'page', 'product' ], LoadMore::loop_types() );
		$this->assertTrue( LoadMore::pages_loop( $this->block( [ 'inherit' => true, 'postType' => 'attachment' ] ) ) );
		$this->assertTrue( LoadMore::pages_loop( $this->block( [] ) ) );

		LoadMore::register( [ 'post_types' => [ 'product' ] ] );

		$this->assertSame( [ 'product' ], LoadMore::loop_types() );
		$this->assertFalse( LoadMore::pages_loop( $this->block() ) );

		$GLOBALS['load_more_wp']['filters']['sugarcommerce_load_more_post_types'][] = static fn( array $types ): array => [ ...$types, 'post' ];

		$this->assertTrue( LoadMore::pages_loop( $this->block() ) );
	}

	public function test_a_loop_with_a_button_is_a_router_region(): void {
		$this->needs_html_api();

		$loop = '<div class="wp-block-query"><ul class="wp-block-post-template"></ul></div>';

		// No button drawn in it yet.
		$this->assertSame( $loop, LoadMore::region( $loop, [ 'attrs' => [ 'queryId' => 7 ] ] ) );

		$nav  = LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'more' ] ], $this->block( [ 'postType' => 'post' ], 7 ) );
		$loop = '<div class="wp-block-query"><ul class="wp-block-post-template"></ul>' . $nav . '</div>';

		$this->assertStringStartsWith( '<div data-wp-interactive="' . LoadMore::STORE . '" data-wp-router-region="sugarcommerce-load-more-7" class="wp-block-query">', LoadMore::region( $loop, [ 'attrs' => [ 'queryId' => 7 ] ] ) );

		// Core's own region, and another loop, are left as they are.
		$core = '<div data-wp-interactive="core/query" data-wp-router-region="query-7" class="wp-block-query">' . $nav . '</div>';

		$this->assertSame( $core, LoadMore::region( $core, [ 'attrs' => [ 'queryId' => 7 ] ] ) );
		$this->assertSame( $loop, LoadMore::region( $loop, [ 'attrs' => [ 'queryId' => 8 ] ] ) );

		LoadMore::forget();

		$this->assertSame( $loop, LoadMore::region( $loop, [ 'attrs' => [ 'queryId' => 7 ] ] ) );
	}

	public function test_the_blocks_own_wrapper_is_kept(): void {
		$this->assertSame( 'class="wp-block-query-pagination is-layout-flex" aria-label="Pagination"', LoadMore::opening( "\n<nav class=\"wp-block-query-pagination is-layout-flex\" aria-label=\"Pagination\"><a>2</a></nav>" ) );
		$this->assertSame( 'class="wp-block-query-pagination"', LoadMore::opening( '<div>2</div>' ) );
	}

	public function test_a_filter_has_the_last_word(): void {
		$this->needs_html_api();

		$GLOBALS['load_more_wp']['filters']['sugarcommerce_load_more_html'][] = static fn( string $html, array $args ): string => $args['style'] . ' ' . $args['next'];

		$this->assertSame( 'scroll /page/3/', LoadMore::render( self::PAGES, [ 'attrs' => [ LoadMore::ATTRIBUTE => 'scroll' ] ], $this->block() ) );
	}

	public function test_the_script_stylesheet_and_editor_are_registered(): void {
		LoadMore::register( [ 'attribute' => 'myshopPagination', 'post_types' => [ 'product' ], 'labels' => [ 'panel' => 'Paging' ] ] );
		LoadMore::assets();

		$module = $GLOBALS['load_more_wp']['modules'][ LoadMore::handle() ];

		$this->assertSame( 'sugarcommerce-load-more', LoadMore::handle() );
		$this->assertStringEndsWith( '/load-more/assets/js/load-more.js', $module['src'] );
		$this->assertSame( '@wordpress/interactivity', $module['deps'][0] );
		$this->assertSame( 'dynamic', $module['deps'][1]['import'] );
		$this->assertStringEndsWith( '/load-more/assets/css/load-more.css', $GLOBALS['load_more_wp']['blocks'][ LoadMore::BLOCK ]['src'] );
		$this->assertFileExists( $GLOBALS['load_more_wp']['blocks'][ LoadMore::BLOCK ]['path'] );

		LoadMore::editor();

		$this->assertContains( 'sugarcommerce-load-more-editor', $GLOBALS['load_more_wp']['enqueued'] );
		$this->assertStringEndsWith( '/load-more/assets/js/editor.js', $GLOBALS['load_more_wp']['scripts']['sugarcommerce-load-more-editor']['src'] );

		$config = json_decode( substr( $GLOBALS['load_more_wp']['inline']['sugarcommerce-load-more-editor'], strlen( 'window.sugarcommerceLoadMore = ' ), -1 ), true );

		$this->assertSame( 'myshopPagination', $config['attribute'] );
		$this->assertSame( [ 'product' ], $config['postTypes'] );
		$this->assertSame( 'Paging', $config['labels']['panel'] );
		$this->assertSame( 'Load as you scroll', $config['labels']['scroll'] );
	}

	public function test_the_rest_module_is_registered_with_no_dependencies(): void {
		$this->assertSame( 'sugarcommerce-load-more-rest', LoadMore::rest() );

		$module = $GLOBALS['load_more_wp']['modules']['sugarcommerce-load-more-rest'];

		$this->assertStringEndsWith( '/load-more/assets/js/rest.js', $module['src'] );
		$this->assertSame( [], $module['deps'] );
	}

	public function test_the_hooks_go_in_once(): void {
		$hooks = array_column( $GLOBALS['load_more_wp']['hooks'], 0 );

		LoadMore::register( [] );

		$this->assertSame( $hooks, array_column( $GLOBALS['load_more_wp']['hooks'], 0 ) );
	}

	public function test_the_stylesheet_keeps_the_look_at_no_specificity(): void {
		$css  = (string) file_get_contents( dirname( __DIR__ ) . '/assets/css/load-more.css' );
		$look = substr( $css, (int) strpos( $css, '/* The look. */' ) );
		$work = substr( $css, (int) strpos( $css, '*/' ), (int) strpos( $css, '/* The look. */' ) - (int) strpos( $css, '*/' ) );

		$this->assertStringContainsString( '.is-sugarcommerce-load-more > :not(.sugarcommerce-load-more__button) {', $work );
		$this->assertStringNotContainsString( ':where(', $work );
		$this->assertSame( substr_count( $look, '{' ), substr_count( $look, ':where(' ) );
		$this->assertStringContainsString( 'var(--wp--preset--font-size--small', $look );

		$script = (string) file_get_contents( dirname( __DIR__ ) . '/assets/js/load-more.js' );

		$this->assertStringContainsString( "'" . LoadMore::EVENT . "'", $script );
		$this->assertStringContainsString( 'export function init()', $script );
	}
}
