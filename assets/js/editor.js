/**
 * "Pagination style" on core's Pagination block in a Query Loop
 * (SugarCommerce\LoadMore\LoadMore::editor()), in the block editor: the
 * setting, and the block drawn as the site draws it -- one "Load more"
 * button in place of the page numbers.
 *
 * The setting is the block attribute the page names (`attribute`, its
 * values `numbers`, `more`, `scroll`), saved with the block, so changing
 * its style keeps it. It is offered where the Query Loop follows the
 * page's query or lists one of `postTypes`. Its words are `labels`.
 *
 * @param {Object} wp     WordPress's scripts.
 * @param {Object} config What the page was given (sugarcommerceLoadMore).
 */
( function ( wp, config ) {
	if ( ! wp || ! wp.hooks || ! wp.blockEditor ) {
		return;
	}

	const el = wp.element.createElement;
	const { Fragment, useEffect } = wp.element;
	const { InspectorControls } = wp.blockEditor;
	const { PanelBody, SelectControl } = wp.components;
	if ( ! config || ! config.attribute ) {
		return;
	}

	const BLOCK = 'core/query-pagination';
	const STYLES = [ 'numbers', 'more', 'scroll' ];
	const ATTRIBUTE = config.attribute;
	const types = config.postTypes || [];
	const labels = config.labels || {};

	/**
	 * Whether a Pagination block pages through a loop that can load more.
	 *
	 * @param {Object} context The block's context.
	 * @return {boolean} Whether it does.
	 */
	function pagesLoop( context ) {
		return (
			!! context?.query?.inherit ||
			types.includes( context?.query?.postType || 'post' )
		);
	}

	/**
	 * The block's setting.
	 *
	 * @param {Object} attributes Its attributes.
	 * @return {string} `numbers`, `more` or `scroll`.
	 */
	function styleOf( attributes ) {
		return STYLES.includes( attributes[ ATTRIBUTE ] )
			? attributes[ ATTRIBUTE ]
			: 'numbers';
	}

	/**
	 * The documents the canvas may be drawn in: the page, and its iframes.
	 *
	 * @return {Document[]} The documents.
	 */
	function documents() {
		const list = [ document ];

		document.querySelectorAll( 'iframe' ).forEach( function ( frame ) {
			try {
				if ( frame.contentDocument ) {
					list.push( frame.contentDocument );
				}
			} catch {
				// Another origin's: not the canvas.
			}
		} );

		return list;
	}

	/**
	 * Draw the block as its button, or as core's page numbers.
	 *
	 * @param {Element} nav    The block.
	 * @param {boolean} button Whether it is a button.
	 */
	function draw( nav, button ) {
		const current = nav.querySelector(
			':scope > .sugarcommerce-load-more__button'
		);

		nav.classList.toggle( 'sugarcommerce-load-more', button );
		nav.classList.toggle( 'is-sugarcommerce-load-more', button );

		if ( ! button ) {
			if ( current ) {
				current.remove();
			}
			return;
		}

		if ( current ) {
			return;
		}

		const link = nav.ownerDocument.createElement( 'span' );

		link.className =
			'wp-block-query-pagination-next wp-element-button sugarcommerce-load-more__button';
		link.textContent = labels.button || '';
		nav.insertBefore( link, nav.firstChild );
	}

	wp.hooks.addFilter(
		'blocks.registerBlockType',
		'sugarcommerce/load-more/attributes',
		function ( settings, name ) {
			if ( BLOCK !== name ) {
				return settings;
			}

			return {
				...settings,
				attributes: {
					...settings.attributes,
					[ ATTRIBUTE ]: {
						type: 'string',
						enum: STYLES,
						default: 'numbers',
					},
				},
			};
		}
	);

	/**
	 * The button in the canvas, kept through core's redraws.
	 *
	 * @param {Object} props The block's props.
	 * @return {null} Nothing of its own.
	 */
	function Button( props ) {
		const { clientId } = props;
		const button = 'numbers' !== styleOf( props.attributes );

		useEffect(
			function () {
				const observers = [];

				documents().forEach( function ( doc ) {
					doc.querySelectorAll(
						'[data-block="' + clientId + '"]'
					).forEach( function ( nav ) {
						draw( nav, button );

						const observer =
							new nav.ownerDocument.defaultView.MutationObserver(
								function () {
									draw( nav, button );
								}
							);

						observer.observe( nav, {
							childList: true,
							attributes: true,
							attributeFilter: [ 'class' ],
						} );
						observers.push( observer );
					} );
				} );

				return function () {
					observers.forEach( function ( observer ) {
						observer.disconnect();
					} );
				};
			},
			[ clientId, button ]
		);

		return null;
	}

	/**
	 * The sidebar's panel.
	 *
	 * @param {Object} props The block's props.
	 * @return {Element} The panel.
	 */
	function Panel( props ) {
		return el(
			InspectorControls,
			null,
			el(
				PanelBody,
				{ title: labels.panel },
				el( SelectControl, {
					__next40pxDefaultSize: true,
					__nextHasNoMarginBottom: true,
					label: labels.show,
					value: styleOf( props.attributes ),
					options: STYLES.map( function ( value ) {
						return { value, label: labels[ value ] || value };
					} ),
					help: labels.help,
					onChange( value ) {
						props.setAttributes( { [ ATTRIBUTE ]: value } );
					},
				} )
			)
		);
	}

	wp.hooks.addFilter(
		'editor.BlockEdit',
		'sugarcommerce/load-more/edit',
		wp.compose.createHigherOrderComponent( function ( BlockEdit ) {
			return function ( props ) {
				if ( BLOCK !== props.name || ! pagesLoop( props.context ) ) {
					return el( BlockEdit, props );
				}

				return el(
					Fragment,
					null,
					el( BlockEdit, props ),
					el( Button, props ),
					props.isSelected ? el( Panel, props ) : null
				);
			};
		}, 'withLoadMore' )
	);
} )( window.wp, window.sugarcommerceLoadMore );
