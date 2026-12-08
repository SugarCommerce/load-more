/**
 * A stand-in for `@wordpress/interactivity`: the config the script reads.
 * A test sets `config[ 'core/router' ]`.
 */
export const config = {};

/**
 * A store's config.
 *
 * @param {string} namespace The store.
 * @return {Object} Its config.
 */
export function getConfig( namespace ) {
	return config[ namespace ] || {};
}
