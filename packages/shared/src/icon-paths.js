/**
 * icon-paths — the path data behind the native stroke set, without the DOM half.
 *
 * `icon()` builds an <svg> with the native `h()` helper, so it stays native; the
 * React port renders the same `d` strings in JSX. Forwarding the table keeps one
 * glyph per name across both surfaces instead of a translation into a stock
 * icon library, which would redraw every glyph.
 */
export { ICONS } from '../../../public/app/core/dom.js';