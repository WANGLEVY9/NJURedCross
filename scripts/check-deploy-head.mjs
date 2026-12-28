import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function readMain() {
  return execFileSync('git', ['ls-remote', '--exit-code', 'origin', 'refs/heads/main'], {
    encoding: 'utf8', timeout: 30000, windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

export function isCurrentMain(sha, read = readMain) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Invalid GITHUB_SHA');
  const match = /^([a-f0-9]{40})\trefs\/heads\/main(?:\r?\n)?$/.exec(read());
  if (!match) throw new Error('Expected exactly one valid main ref');
  return match[1] === sha;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const deploy = isCurrentMain(process.env.GITHUB_SHA);
  appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${deploy}\n`);
  if (!deploy) console.log('This commit is no longer the head of main. Skipping deployment.');
}
