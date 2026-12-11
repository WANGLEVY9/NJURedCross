/**
 * The credential policy must stay identical to the module the server enforces.
 * A drifted forward is how a page starts accepting a password the server rejects,
 * or showing a hint that contradicts the rejection message.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as nativePolicy from '../../../public/app/core/password-policy.js';
import * as policy from '../src/password-policy.js';

test('password-policy forwards every native export', () => {
  const expected = Object.keys(nativePolicy).sort();
  assert.deepEqual(Object.keys(policy).sort(), expected);
  for (const name of expected) assert.equal(policy[name], nativePolicy[name], `not the same binding: ${name}`);
});

test('the policy accepts a compliant password and names every missing class', () => {
  assert.equal(policy.passwordPolicyError('Abcdef1!'), '');
  assert.equal(policy.passwordPolicyError('abcdef1!'), policy.PASSWORD_HINT);
  assert.equal(policy.passwordPolicyError('ABCDEF1!'), policy.PASSWORD_HINT);
  assert.equal(policy.passwordPolicyError('Abcdefg!'), policy.PASSWORD_HINT);
  assert.equal(policy.passwordPolicyError('Abcdefg1'), policy.PASSWORD_HINT);
  assert.equal(policy.passwordPolicyError('Ab1!'), policy.PASSWORD_HINT);
  assert.equal(policy.passwordPolicyError(`${'Ab1!'.repeat(18)}x`), policy.PASSWORD_HINT);
  assert.equal(policy.passwordPolicyError('Abcdef1!\u0000'), policy.PASSWORD_HINT);
  assert.equal(policy.passwordPolicyError(null), policy.PASSWORD_HINT);
});

test('the length bounds are the server bounds, not a rounded guess', () => {
  assert.equal(policy.MIN_PASSWORD_LENGTH, 8);
  assert.equal(policy.MAX_PASSWORD_LENGTH, 72);
  assert.equal(policy.passwordPolicyError('Ab1!'.repeat(18)), '');
});

test('registration identity checks the name before the student id', () => {
  assert.equal(policy.realNameError('张三'), '');
  assert.equal(policy.realNameError('Anne-Marie O’Neil'), '');
  assert.equal(policy.realNameError(''), '请填写真实姓名（最多 40 个字符）。');
  assert.equal(policy.registrationProfileError('张三', '231000001'), '');
  assert.equal(policy.registrationProfileError('张三', '23100'), '请填写真实学号（6～20 位数字）。');
  assert.equal(policy.registrationProfileError('', '23100'), '请填写真实姓名（最多 40 个字符）。');
});