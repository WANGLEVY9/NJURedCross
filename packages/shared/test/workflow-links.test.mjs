import assert from 'node:assert/strict';
import test from 'node:test';
import * as native from '../../../public/app/portal/workflow-links.js';
import * as shared from '@njuredcross/shared/workflow-links';

test('both portals use the same workflow links and scheduled shift selection', () => {
  for (const name of ['workflowEventPath', 'workflowGroupFor', 'workflowShiftFallback']) {
    assert.equal(typeof shared[name], 'function');
    assert.equal(shared[name], native[name]);
  }
});
