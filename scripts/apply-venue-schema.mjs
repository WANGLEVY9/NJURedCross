// Defaults to metadata-only preview. No automatic business migration on deployment.
import { Base } from 'seatable-api';
import { createSeaTableAccess } from '../lib/seatable-auth.js';
import { ensureVenueSchema } from '../lib/materials/venue-schema.js';
try {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply'), confirmed = args.includes('--confirm=ADD-VENUE');
  if (apply !== confirmed || new Set(args).size !== args.length || args.some(arg => !['--apply', '--confirm=ADD-VENUE'].includes(arg))) throw Error();
  const token = process.env.SEATABLE_API_TOKEN?.trim(), uuid = process.env.SEATABLE_BUSINESS_BASE_UUID?.trim();
  if (!token || !uuid) throw Error();
  const server = process.env.SEATABLE_SERVER_URL || 'https://table.nju.edu.cn';
  if (new URL(server).origin !== 'https://table.nju.edu.cn') throw Error();
  const client = await createSeaTableAccess(new Base({ server, APIToken: token }))();
  const report = await ensureVenueSchema(client, { expectedUuid: uuid, apply, confirmation: confirmed ? 'ADD-VENUE' : '' });
  console.log(JSON.stringify(report));
} catch { console.error('场地借用表结构检查未完成；请核对目标 Base、凭据、字段类型与确认参数。'); process.exitCode = 1; }
