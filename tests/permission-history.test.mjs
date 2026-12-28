import assert from 'node:assert/strict';
import test from 'node:test';
import { ACCOUNT_TABLE } from '../lib/identity/store.js';
import { prepareAdminPermissionPlan, migrateAdminPermissions } from '../lib/identity/admin-permission-migration.js';
import { organizationAuthority } from '../lib/events/organization-authority.js';
import { compileWorkspaceRoster } from '../lib/events/workspace-providers.js';
import { workflowRoutes } from '../lib/events/workflow-api.js';
import { apiFailure } from '../lib/http/errors.js';

test('interrupted scope migration resumes from the frozen plan and leaves independently edited grants alone', async () => {
  const rows = ['one', 'two'].map(id => ({
    _id: id, 账号ID: 'synthetic-' + id, 角色: 'platform_admin', 权限范围: id === 'one' ? '  ' : '',
  }));
  const original = structuredClone(rows);
  const writes = [];
  let snapshot;
  const base = {
    dtableUuid: 'local-only',
    async getRow(table, id) {
      assert.equal(table, ACCOUNT_TABLE);
      return { ...rows.find(row => row._id === id) };
    },
    async updateRow(table, id, fields) {
      assert.ok(snapshot);
      assert.equal(table, ACCOUNT_TABLE);
      assert.deepEqual(Object.keys(fields), ['权限范围']);
      writes.push([id, fields.权限范围]);
      Object.assign(rows.find(row => row._id === id), fields);
      // The second assignment changed between preflight and its per-row recheck.
      if (writes.length === 1) rows[1].权限范围 = 'community';
    },
  };
  const plan = prepareAdminPermissionPlan(rows, base.dtableUuid);
  plan.entries[0].scopes = ['events'];
  plan.entries[1].scopes = [];
  await assert.rejects(migrateAdminPermissions(base, rows, plan, {
    mode: 'apply', freezePlan: async () => { snapshot = structuredClone(plan); },
  }), /执行期间变化/);
  const resume = mode => migrateAdminPermissions(base, rows, snapshot, { mode, resume: true });
  for (const mode of ['apply', 'rollback']) await assert.rejects(resume(mode), /计划之外/);
  assert.equal(rows[1].权限范围, 'community');
  assert.deepEqual(writes, [['one', 'events']]);
  rows[1].权限范围 = original[1].权限范围;
  assert.deepEqual(await resume('apply'), { total: 2, pending: 1, changed: 1 });
  assert.deepEqual(writes, [['one', 'events'], ['two', 'none']]);
  assert.equal((await resume('rollback')).changed, 2);
  assert.equal((await resume('rollback')).changed, 0);
  assert.deepEqual(rows, original);
  assert.equal(writes.length, 4);
});

test('regional assignments follow explicit grants and distinguish module, area and role denials', async () => {
  const account = { accountId: 'local-chair', role: 'platform_admin', emailVerified: true, studentId: '999901' };
  const assigned = [{ accountId: account.accountId, region: 'suzhou', role: 'presidium', categories: [] }];
  const base = { query: () => assert.fail('should rely on the configured regional roster') };
  const reads = [];
  for (const [permissions, allowed] of [['none', false], ['events', true], ['materials', false]]) {
    const current = { ...account, permissions };
    const workspaceRoster = compileWorkspaceRoster(assigned, [current]);
    assert.equal(workspaceRoster.rows[0].active, allowed);
    const authority = await organizationAuthority(current, base, [], { workspaceRoster });
    assert.deepEqual(authority.statisticsRegions, allowed ? ['suzhou'] : []);
    const result = await workflowRoutes({ method: 'GET', headers: {} }, {},
      new URL('https://local.invalid/api/volunteer/workflow/activity-statistics'), {
        requirePortalSession: () => current, getEventAuthority: async () => authority,
        getWorkflow: async () => ({ statistics: async ({ regions }) => { reads.push(regions); return {}; } }),
        json: (_res, status, payload) => ({ status, payload }),
      });
    if (!allowed) {
      assert.equal(result.status, 403);
      assert.equal(result.payload.code, 'permission_denied');
      assert.equal(result.payload.requiredScope, 'events');
      assert.equal(result.payload.requiredRole, undefined);
    } else {
      assert.equal(result.status, 200);
      authority.assertCreate({ center: '生命中心', region: 'suzhou' });
      for (const [check, role] of [
        [() => authority.assertCreate({ center: '生命中心', region: 'nanjing' }), 'activity_creator'],
        [() => authority.assertGlobal(), 'activity_global_manager'],
      ]) {
        assert.throws(check, error => {
          const { status, payload } = apiFailure(error);
          assert.equal(status, 403);
          assert.equal(payload.code, 'event_scope_forbidden');
          assert.equal(payload.requiredRole, role);
          assert.equal(payload.requiredScope, undefined);
          return true;
        });
      }
    }
  }
  assert.deepEqual(reads, [['suzhou']]);
});
