import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIAL_TABLES } from '../lib/materials/service.js';
import { materialProductionFixture, productionManager, productionOwner } from './helpers/material-production-fixture.js';

async function fixture(t) {
  const f = await materialProductionFixture();
  t.after(() => f.close());
  const rows = f.data[MATERIAL_TABLES.inventory];
  const kit = rows.find(row => row._id === 'synthetic-kit');
  const pressure = rows.find(row => row._id === 'synthetic-pressure');
  return { ...f, kit, pressure, scan: code => f.workflow.scan(productionManager, code) };
}

test('canonical, bare row ID and registered legacy labels resolve to the same live inventory item', async t => {
  const { kit, scan, writes, workflow } = await fixture(t);
  kit['资产编码'] = 'Legacy-Kit-042';
  const current = (await scan('NJU-RC-synthetic-kit')).item;
  assert.equal(current.id, kit._id);
  assert.equal(current.code, 'NJU-RC-synthetic-kit');
  assert.deepEqual((await scan(kit._id)).item, current);
  assert.deepEqual((await scan('  Legacy-Kit-042\r\n')).item, current);
  await assert.rejects(workflow.scan(productionOwner, kit['资产编码']), { statusCode: 403 });
  assert.equal(writes.length, 0);
});

test('scan never guesses from partial codes, names, case changes or links', async t => {
  const { kit, scan } = await fixture(t);
  kit['资产编码'] = 'Legacy-Kit-042';
  await assert.rejects(scan('  '), { statusCode: 400 });
  for (const code of ['synthetic-ki', 'NJU-RC-synthetic-KIT', 'Legacy-Kit', 'legacy-kit-042', kit['物资名称'], 'https://example.invalid/synthetic-kit']) {
    await assert.rejects(scan(code), { statusCode: 404 }, code);
  }
});

test('canonical labels win over obsolete aliases, ambiguous legacy labels fail without writing', async t => {
  const { kit, pressure, scan, writes } = await fixture(t);
  const current = `NJU-RC-${kit._id}`;
  pressure['资产编码'] = current;
  assert.equal((await scan(current)).item.id, kit._id);
  kit['资产编码'] = pressure['资产编码'] = 'legacy-duplicate';
  await assert.rejects(scan('legacy-duplicate'), { statusCode: 409 });
  pressure['资产编码'] = kit._id;
  await assert.rejects(scan(kit._id), { statusCode: 409 });
  kit['资产编码'] = kit._id;
  delete pressure['资产编码'];
  assert.equal((await scan(kit._id)).item.id, kit._id);
  assert.equal(writes.length, 0);
});
