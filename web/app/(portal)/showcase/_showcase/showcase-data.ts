'use client';

/**
 * Data boundary for 宣传展示 — port of showcase-board.js:107-115.
 *
 * `GET /api/public/showcase` is public: no session, no gate, no CSRF. The call
 * goes through `request()`, which already reports exactly one `api` phase, so it
 * is deliberately NOT wrapped in `timeBrowserPhase(..., 'api', …)`.
 *
 * Covers are never fetched here. `/api/public/showcase/covers/:id` and
 * `/design-cover/:id` answer 302 (cache-control: no-store) to a managed photo —
 * the same path production uses when it redirects into NJU Box — so the `<img>`
 * follows the redirect itself and the bytes stay out of the JS bundle.
 */
import { request } from '@/lib/api';
import { EMPTY_SHOWCASE, type ShowcaseModel, type ShowcasePayload } from './showcase-model';

export async function loadShowcase(): Promise<ShowcaseModel> {
  const payload = await request<ShowcasePayload>('/api/public/showcase');
  const boards = payload.boards ?? {};
  return {
    posts: boards.posts ?? null,
    designs: boards.designs ?? null,
    total: payload.total ?? EMPTY_SHOWCASE.total,
  };
}