/**
 * A stand-in for `@wordpress/interactivity-router`: navigate() draws the
 * markup it is given as the router would draw a region, by putting the
 * new page's body in place of this one's, and keeps what it was asked.
 */
export const calls = [];

export const actions = {
	/**
	 * Draw a page.
	 *
	 * @param {string} href    The address.
	 * @param {Object} options What it was told (`html`, `replace`...).
	 * @return {Promise<void>} Settles once drawn.
	 */
	async navigate( href, options ) {
		calls.push( { href, options } );

		const doc = new window.DOMParser().parseFromString(
			options.html,
			'text/html'
		);

		document.body.replaceWith( document.importNode( doc.body, true ) );
		window.history.replaceState( { router: true }, '' );
	},
};
