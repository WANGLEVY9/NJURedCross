import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

/** Private, deploy-independent map from login name to content-addressed avatar. */
export function createAccountAvatarStore(file) {
  const path = resolve(file);
  const keys = new Map();
  let pending = Promise.resolve();
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    try {
      const parsed = JSON.parse(await readFile(path, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [username, key] of Object.entries(parsed)) {
          if (/^[a-f0-9]{64}$/.test(String(key))) keys.set(username, String(key));
        }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }

  async function initialize() {
    await mkdir(dirname(path), { recursive: true });
    await load();
  }

  function get(username) {
    return keys.get(String(username || '').trim()) || null;
  }

  async function set(username, key) {
    const name = String(username || '').trim();
    if (!name || !/^[a-f0-9]{64}$/.test(String(key))) throw new Error('Invalid avatar mapping');
    await load();
    const snapshot = Object.fromEntries(keys.set(name, String(key)));
    pending = pending.then(async () => {
      const temp = `${path}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(snapshot), { mode: 0o600 });
      await rename(temp, path);
    });
    return pending;
  }

  return { initialize, get, set };
}
