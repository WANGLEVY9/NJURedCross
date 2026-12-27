import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Load the actual handlers with synthetic dependencies, without starting the
// application, opening a production database or reading any account files.
export function serverFunctions(names, bindings, file = new URL('../../server.js', import.meta.url)) {
  const source = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  const code = names.map(name => {
    const first = source.match(new RegExp('^(?:async )?function ' + name + '\\(.*$', 'm'));
    if (!first) throw Error('Missing server function ' + name);
    if (first[0].endsWith('}')) return first[0];
    const end = source.indexOf('\n}', first.index);
    if (end < 0) throw Error('Missing function end ' + name);
    return source.slice(first.index, end + 2);
  }).join('\n');
  return runInNewContext(code + '\n;({' + names.join(',') + '})', bindings);
}
