import type { NextConfig } from 'next';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nativeInputs from './native-inputs.json';

/**
 * The Next app lives in `web/`, but the framework-neutral shared package
 * (`packages/shared`) re-exports pure logic from the native `public/app/**`
 * modules. Both are outside the app directory, so the workspace root must be
 * declared for Turbopack resolution and for output file tracing.
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Next's default build id is random per build, which would make the release
 * blob (scripts/package-release.py) differ on every native-only deploy and
 * restart the sibling service for nothing. Hash the build inputs instead.
 * Generated artifacts are excluded: the release blob itself, .next, and the
 * incremental tsc cache would otherwise feed their own output back in.
 */
const IGNORED_DIRS = new Set(['node_modules', '.next', '.turbo', 'release', '.git']);
const IGNORED_FILES = new Set(['tsconfig.tsbuildinfo', 'next-env.d.ts']);

function collectInputs(dir: string, files: string[]): void {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Any .next* directory is build output, including the alternate distDir a
      // second dev instance uses; hashing it would feed the build id its own output.
      if (!entry.name.startsWith('.next') && !IGNORED_DIRS.has(entry.name)) collectInputs(full, files);
    } else if (entry.isFile() && !IGNORED_FILES.has(entry.name)) {
      files.push(full);
    }
  }
}

function stableBuildId(): string {
  // Keep this list and the byte framing in sync with ops/server/sync-build.py.
  // The shared package re-exports native files which are inlined in Next chunks.
  const files = ['package-lock.json', ...nativeInputs.files].map(file => path.join(repoRoot, file));
  for (const dir of ['web', 'packages/shared', ...nativeInputs.directories]) {
    collectInputs(path.join(repoRoot, dir), files);
  }
  const names = files
    .map(file => path.relative(repoRoot, file).split(path.sep).join('/'))
    // The native server emits these bundles from the source styles at release time.
    .filter(name => !/^public\/styles\/app[^/]*\.css$/.test(name));
  const hash = createHash('sha256');
  for (const name of [...new Set(names)].sort()) {
    const file = path.join(repoRoot, name);
    hash.update(name);
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 24);
}

/**
 * Local development only. In production nginx serves `/api/*` and `/assets/*`
 * from the native origin, so the Next app must not proxy them.
 *
 * The two origins are deliberately separate: API reads come from the synthetic
 * workflow backend, while assets come from a plain static server rooted at the
 * real `public/`. Pointing assets at the synthetic backend would synthesise the
 * managed media that production is missing and hide the real fallback chain.
 */
const devOrigins =
  process.env.NODE_ENV === 'development'
    ? {
        api: process.env.NATIVE_ORIGIN ?? 'http://127.0.0.1:3121',
        assets: process.env.NATIVE_ASSET_ORIGIN ?? 'http://127.0.0.1:3122',
      }
    : null;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The materials domain has its own synthetic backend with its own session and
  // CSRF token, so it cannot share a dev proxy with the workflow backend. A second
  // dev instance therefore needs its own build directory; the release contract
  // still reads the default .next.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // Next blocks dev resources (the HMR upgrade) from hosts other than the one it
  // advertises. Local verification browses 127.0.0.1 while dev advertises
  // localhost, so without this the HMR handshake fails in the browser only.
  allowedDevOrigins: ['127.0.0.1'],
  // Hides the idle dev badge so it cannot obstruct browser automation. It does
  // not remove the devtools panel, which injects its own non-nonced <style> and
  // therefore logs CSP violations in dev only — see web/NOTES.md §10.
  devIndicators: false,
  // The production receiver deploys .next/standalone (release packaging contract).
  output: 'standalone',
  // All images are served directly from /assets/* or /api/* without next/image
  // optimization, so keep unused sharp/@img native binaries out of the release tarball.
  images: {
    unoptimized: true,
  },
  outputFileTracingExcludes: {
    '*': ['**/node_modules/sharp/**', '**/node_modules/@img/**'],
  },
  generateBuildId: async () => stableBuildId(),
  outputFileTracingRoot: repoRoot,
  turbopack: {
    root: repoRoot,
  },
  typescript: {
    // The foundation must typecheck cleanly; never silence build errors.
    ignoreBuildErrors: false,
  },
  // Native ESM modules under public/app are plain JavaScript; let Next compile them.
  transpilePackages: ['@njuredcross/shared'],
  ...(devOrigins
    ? {
        async rewrites() {
          // Opt-in: with MORNING_ORIGIN unset the dev proxy is byte-for-byte unchanged.
          const morning = process.env.MORNING_ORIGIN;
          return [
            ...(morning
              ? [
                  { source: '/api/morning/:path*', destination: `${morning}/api/morning/:path*` },
                  { source: '/api/public/warmth/:path*', destination: `${morning}/api/public/warmth/:path*` },
                  {
                    source: '/api/portal/me',
                    has: [{ type: 'query' as const, key: 'view', value: 'warmth' }],
                    destination: `${morning}/api/portal/me?view=warmth`,
                  },
                ]
              : []),
            { source: '/api/:path*', destination: `${devOrigins.api}/api/:path*` },
            { source: '/assets/:path*', destination: `${devOrigins.assets}/assets/:path*` },
          ];
        },
      }
    : {}),
};

export default nextConfig;