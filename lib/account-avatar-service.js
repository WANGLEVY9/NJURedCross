import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createAccountAvatarStore } from './account-avatar-store.js';

/** Private avatar bytes + login mapping, rooted in the deploy-independent state dir. */
export async function createAccountAvatarService({ dir, mappingFile }) {
  const directory = resolve(dir);
  const store = createAccountAvatarStore(mappingFile);
  await Promise.all([mkdir(directory, { recursive: true }), store.initialize()]);

  const keyOf = value => (/^[a-f0-9]{64}$/.test(String(value || '')) ? String(value) : null);
  const file = key => resolve(directory, `${key}.webp`);

  return {
    get: username => store.get(username),
    key: keyOf,
    async save(username, key, buffer) {
      const safeKey = keyOf(key);
      if (!safeKey || !Buffer.isBuffer(buffer)) throw new Error('Invalid avatar data');
      await writeFile(file(safeKey), buffer);
      await store.set(username, safeKey);
      return `/api/account-avatar/${safeKey}`;
    },
    async read(key) {
      const safeKey = keyOf(key);
      return safeKey ? readFile(file(safeKey)) : null;
    },
  };
}
