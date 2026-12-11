'use client';

/**
 * Hands the per-request CSP nonce to libraries that inject a <style> element at
 * runtime. Radix's scroll lock (react-remove-scroll → react-style-singleton)
 * creates a style tag through `get-nonce`; without this it would be blocked by
 * `style-src-elem 'self' 'nonce-…'`.
 *
 * Rendered first in the root layout so the nonce is registered before any
 * overlay can mount. Setting it is idempotent and touches no React state.
 */
import { setNonce } from 'get-nonce';

export function NonceRegistrar({ nonce }: { nonce?: string }) {
  if (nonce) setNonce(nonce);
  return null;
}