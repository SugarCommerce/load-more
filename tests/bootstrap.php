<?php
/**
 * PHPUnit bootstrap.
 *
 * A library, not a plugin: there is no WordPress to load. What it asks of
 * WordPress is stubbed and recorded, and a block is a small stand-in for
 * WP_Block with the context a Query Loop gives its Pagination block. Its
 * HTML API (WP_HTML_Tag_Processor), which the button is drawn and a Query
 * Loop marked with, is WordPress's own code and is read from a WordPress
 * on disk -- WP_CORE_DIR, the install this clone sits in, or
 * /tmp/wordpress (CI) -- and the tests that need it are skipped without
 * one.
 *
 * @package SugarCommerce\LoadMore
 */

declare( strict_types=1 );

define( 'WP_CONTENT_DIR', dirname( __DIR__, 5 ) );

$load_more_core = array_values(
	array_filter(
		[ (string) getenv( 'WP_CORE_DIR' ), dirname( __DIR__, 6 ), '/tmp/wordpress' ],
		static fn( string $dir ): bool => '' !== $dir && is_file( rtrim( $dir, '/' ) . '/wp-includes/html-api/class-wp-html-tag-processor.php' )
	)
);

define( 'ABSPATH', [] !== $load_more_core ? rtrim( $load_more_core[0], '/' ) . '/' : '/srv/www/' );

if ( [] !== $load_more_core ) {
	foreach ( [ 'class-wp-html-attribute-token', 'class-wp-html-span', 'class-wp-html-text-replacement', 'class-wp-html-decoder', 'class-wp-html-tag-processor' ] as $load_more_file ) {
		require_once ABSPATH . 'wp-includes/html-api/' . $load_more_file . '.php';
	}

	require_once ABSPATH . 'wp-includes/class-wp-token-map.php';

	if ( is_file( ABSPATH . 'wp-includes/utf8.php' ) ) {
		require_once ABSPATH . 'wp-includes/utf8.php';
	}
	require_once ABSPATH . 'wp-includes/html-api/html5-named-character-references.php';
}

/**
 * A block, as far as LoadMore reads one: its context.
 */
class WP_Block {

	/**
	 * The context its Query Loop gives it.
	 *
	 * @var array<string, mixed>
	 */
	public array $context = [];

	/**
	 * A block with a context.
	 *
	 * @param array<string, mixed> $context The context.
	 */
	public function __construct( array $context = [] ) {
		$this->context = $context;
	}
}

/**
 * A query, as far as LoadMore::total() reads one: how many it found.
 */
class WP_Query {

	/**
	 * How many posts match, on every page.
	 *
	 * @var int
	 */
	public int $found_posts = 0;

	/**
	 * Run a query: what it was asked is kept, the count is the test's.
	 *
	 * @param array<string, mixed> $vars Its variables.
	 */
	public function __construct( array $vars = [] ) {
		$GLOBALS['load_more_wp']['queried'][] = $vars;
		$this->found_posts                    = (int) $GLOBALS['load_more_wp']['found'];
	}
}

$GLOBALS['load_more_wp'] = [];

/**
 * Forget what a previous test asked WordPress for.
 *
 * @return void
 */
function load_more_reset(): void {
	$GLOBALS['load_more_wp'] = [
		'enqueued' => [],
		'modules'  => [],
		'blocks'   => [],
		'scripts'  => [],
		'inline'   => [],
		'filters'  => [],
		'hooks'    => [],
		'vars'     => [],
		'queried'  => [],
		'found'    => 0,
	];
	$GLOBALS['wp_query'] = null;
	$_GET                = [];
}

load_more_reset();

function esc_attr( $text ) {
	return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' );
}

function esc_html( $text ) {
	return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' );
}

function esc_url( $url ) {
	return htmlspecialchars( (string) $url, ENT_QUOTES, 'UTF-8' );
}

function __( $text, $domain = 'default' ) {
	return $text;
}

function _n( $single, $plural, $number, $domain = 'default' ) {
	return 1 === (int) $number ? $single : $plural;
}

function number_format_i18n( $number, $decimals = 0 ) {
	return number_format( (float) $number, (int) $decimals );
}

function _doing_it_wrong( ...$args ) {
}

function wp_kses_uri_attributes() {
	return [ 'action', 'cite', 'data', 'formaction', 'href', 'poster', 'src', 'xmlns' ];
}

function wp_unslash( $value ) {
	return is_string( $value ) ? stripslashes( $value ) : $value;
}

function wp_json_encode( $data ) {
	return json_encode( $data );
}

function add_filter( $hook, $callback, $priority = 10, $args = 1 ) {
	$GLOBALS['load_more_wp']['hooks'][] = [ $hook, $priority ];

	return true;
}

function add_action( $hook, $callback, $priority = 10, $args = 1 ) {
	return add_filter( $hook, $callback, $priority, $args );
}

function apply_filters( $hook, $value, ...$args ) {
	foreach ( $GLOBALS['load_more_wp']['filters'][ $hook ] ?? [] as $callback ) {
		$value = $callback( $value, ...$args );
	}

	return $value;
}

function get_post_types( $args = [] ) {
	return [
		'post'       => 'post',
		'page'       => 'page',
		'attachment' => 'attachment',
		'product'    => 'product',
	];
}

function get_query_var( $name, $fallback = '' ) {
	return $GLOBALS['load_more_wp']['vars'][ $name ] ?? $fallback;
}

function build_query_vars_from_query_block( $block, $page ) {
	return [
		'post_type'      => $block->context['query']['postType'] ?? 'post',
		'posts_per_page' => (int) ( $block->context['query']['perPage'] ?? 10 ),
	];
}

function wp_register_script_module( $id, $src, $deps = [], $version = false ) {
	$GLOBALS['load_more_wp']['modules'][ $id ] = [
		'src'  => $src,
		'deps' => $deps,
	];
}

function wp_enqueue_script_module( $id ) {
	$GLOBALS['load_more_wp']['enqueued'][] = 'module:' . $id;
}

function wp_enqueue_block_style( $block, $args ) {
	$GLOBALS['load_more_wp']['blocks'][ $block ] = $args;
}

function wp_register_script( $handle, $src, $deps = [], $ver = false, $args = true ) {
	$GLOBALS['load_more_wp']['scripts'][ $handle ] = [
		'src'  => $src,
		'deps' => $deps,
	];

	return true;
}

function wp_enqueue_script( $handle, $src = '', $deps = [], $ver = false, $args = true ) {
	$GLOBALS['load_more_wp']['enqueued'][] = $handle;
}

function wp_add_inline_script( $handle, $data, $position = 'after' ) {
	$GLOBALS['load_more_wp']['inline'][ $handle ] = $data;

	return true;
}

function wp_normalize_path( $path ) {
	return (string) preg_replace( '#/+#', '/', str_replace( '\\', '/', (string) $path ) );
}

function site_url( $path = '' ) {
	return 'https://example.test' . $path;
}

function content_url( $path = '' ) {
	return 'https://example.test/wp-content' . $path;
}

require_once dirname( __DIR__ ) . '/vendor/autoload.php';
