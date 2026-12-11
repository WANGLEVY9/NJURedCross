import type { NextConfig } from 'next';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
      if (!IGNORED_DIRS.has(entry.name)) collectInputs(full, files);
    } else if (entry.isFile() && !IGNORED_FILES.has(entry.name)) {
      files.push(full);
    }
  }
}

function stableBuildId(): string {
  const files: string[] = [];
  for (const root of [path.join(repoRoot, 'web'), path.join(repoRoot, 'packages', 'shared')]) {
    collectInputs(root, files);
  }
  const hash = createHash('sha256');
  for (const file of files.sort()) {
    hash.update(path.relative(repoRoot, file));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 24);
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The production receiver deploys .next/standalone (release packaging contract).
  output: 'standalone',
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
};

export default nextConfig;