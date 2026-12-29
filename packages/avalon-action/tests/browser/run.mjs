// Run against the HTML from this checkout. No fixtures from the platform.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const modes = {
  core: ['hall', 'press', 'handoff', 'audio', 'matrix', 'touch', 'solo', 'resilience', 'cold-start'],
  graphics: ['pixels', 'motion'],
  shared: ['shared'],
};
const parts = process.argv.slice(2);
for (const part of parts) {
  if (!Object.hasOwn(modes, part)) throw new Error('Choose core, graphics, shared or omit for all.');
}
const env = {
  ...process.env,
  BASELINE: '0',
  TABLEFILE: resolve(root, 'play.html'),
  PROOF_DIR: resolve(process.env.PROOF_DIR || resolve(root, '.proof')),
  PIXEL_SIZES: '568x320,667x375,844x390,320x568,390x844,1280x720,1440x900,1024x768',
};
function run(script, extra = []) {
  const result = spawnSync(process.execPath, [script, ...extra], { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(script + ' failed');
}
run('build.mjs');
for (const name of parts.length ? parts : Object.keys(modes)) {
  for (const suite of modes[name]) {
    run('tests/browser/' + suite + '.cjs', suite === 'motion' ? ['10', '9-hidden', '9-rumor'] : []);
  }
  console.log('Passed', name);
}
