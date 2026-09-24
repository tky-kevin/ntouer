import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeGrades, gradePoint, gradeTrend } from './grades.ts';
import { gradeSummary } from './model.ts';
const grade = (score: number | null, credits = 2) => ({
  title: 'synthetic',
  type: '選修',
  score,
  credits,
});
test('NTOU GPA boundary grades and failed credits use the official 4.0 formula', () => {
  assert.deepEqual(
    [0, 49, 50, 59, 60, 69, 70, 79, 80, 100].map(gradePoint),
    [0, 0, 1, 1, 2, 2, 3, 3, 4, 4],
  );
  const summary = analyzeGrades([
    grade(80, 10),
    grade(70, 8),
    grade(60, 6),
    grade(50, 6),
    grade(0, 2),
  ]);
  assert.equal(summary.gpa, 82 / 32);
  assert.equal(summary.credits, 32);
});
test('unpublished, temporary, zero-credit and nonnumeric grades never become GPA zeros', () => {
  assert.equal(analyzeGrades([{ ...grade(null), temporaryScore: 90 }]).gpa, null);
  assert.equal(analyzeGrades([grade(80), grade(null), grade(0, 0)]).gpa, 4);
  assert.equal(analyzeGrades([grade(0)]).gpa, 0);
  assert.equal(analyzeGrades([grade(101)]).gpa, null);
});
test('trend preserves unpublished gaps and numeric year/semester ordering', () => {
  const rows = gradeTrend({ '115-1': [grade(null)], '114-4': [grade(75)], '114-2': [grade(80)] });
  assert.deepEqual(
    rows.map((r) => r.term),
    ['114-2', '114-4', '115-1'],
  );
  assert.equal(rows[2].average, null);
});

test('overview and analysis share valid numeric grades while total credits include pending courses', () => {
  const rows = [grade(80, 3), grade(null, 2), grade(150, 4), grade(-1, 1), grade(90, 0)];
  assert.equal(gradeSummary(rows).average, analyzeGrades(rows).average?.toFixed(1));
  assert.equal(gradeSummary(rows).average, '80.0');
  assert.equal(gradeSummary(rows).credits, 10);
  assert.equal(gradeSummary(rows).earned, 3);
  assert.equal(gradeSummary([grade(150)]).average, '—');
});
