import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidSmokeReport } from './release-evidence.mjs';

const now = Date.parse('2026-09-21T12:00:00.000Z');
const candidate = {
  target: 'https://staging.example',
  sha: 'a'.repeat(40),
  now,
};
const report = {
  target: candidate.target,
  sha: candidate.sha,
  passed: true,
  requireComplete: true,
  checkedAt: '2026-09-21T11:00:00.000Z',
};

test('complete evidence for the exact candidate is valid through the 24-hour boundary', () => {
  for (const age of [0, 1, 60 * 60 * 1000, 24 * 60 * 60 * 1000]) {
    const checkedAt = new Date(now - age).toISOString();
    assert.equal(isValidSmokeReport({ ...report, checkedAt }, candidate), true);
  }
});

test('a future or expired report is rejected even by one millisecond', () => {
  for (const age of [-1, -24 * 60 * 60 * 1000, 24 * 60 * 60 * 1000 + 1]) {
    const checkedAt = new Date(now - age).toISOString();
    assert.equal(isValidSmokeReport({ ...report, checkedAt }, candidate), false, checkedAt);
  }
});

test('missing, malformed and non-string timestamps cannot count as fresh evidence', () => {
  for (const checkedAt of [
    undefined,
    null,
    '',
    'not-a-date',
    now,
    {},
    [],
    '2026-09-21',
    '2026-09-21T11:00:00',
    '2026-09-21T11:00:00.000Z trailing text',
    '2026-09-21T25:00:00.000Z',
  ]) {
    assert.equal(isValidSmokeReport({ ...report, checkedAt }, candidate), false, String(checkedAt));
  }
});

test('calendar overflow is rejected instead of being silently normalized by Date.parse', () => {
  const checkedAt = '2026-02-30T00:00:00.000Z';
  const clock = Date.parse('2026-03-02T01:00:00.000Z');
  assert.equal(isValidSmokeReport({ ...report, checkedAt }, { ...candidate, now: clock }), false);
});

test('report must match both the candidate SHA and the exact staging target', () => {
  for (const mismatch of [
    { sha: 'b'.repeat(40) },
    { sha: undefined },
    { target: 'https://production.example' },
    { target: candidate.target + '/unrelated' },
    { target: undefined },
  ]) {
    assert.equal(isValidSmokeReport({ ...report, ...mismatch }, candidate), false);
  }
});

test('passed and requireComplete must both be boolean true, never truthy substitutes', () => {
  for (const field of ['passed', 'requireComplete']) {
    for (const value of [undefined, null, false, 'false', 'true', 1, [], {}]) {
      assert.equal(isValidSmokeReport({ ...report, [field]: value }, candidate), false, field);
    }
  }
});

test('invalid report shapes fail closed without throwing', () => {
  for (const value of [undefined, null, [], 'report', 1, true]) {
    assert.equal(isValidSmokeReport(value, candidate), false);
  }
});

test('an invalid reference clock cannot validate evidence', () => {
  for (const clock of [undefined, NaN, Infinity, -Infinity, '2026-09-21T12:00:00.000Z']) {
    assert.equal(isValidSmokeReport(report, { ...candidate, now: clock }), false);
  }
});
