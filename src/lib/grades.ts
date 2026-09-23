import type { Grade } from '../../packages/contracts/index.ts';
import { isGradeScore } from '../../packages/contracts/validation.ts';
export { GPA_SOURCE } from '../../packages/contracts/index.ts';
export const gradePoint = (score: number) =>
  score >= 80 ? 4 : score >= 70 ? 3 : score >= 60 ? 2 : score >= 50 ? 1 : 0;
export const completedGrades = <T extends { score: number | null; credits: number }>(rows: T[]) =>
  rows.filter((r) => isGradeScore(r.score) && Number.isFinite(r.credits) && r.credits > 0);
export function analyzeGrades(rows: Grade[]) {
  const completed = completedGrades(rows);
  const credits = completed.reduce((n, r) => n + r.credits, 0);
  const average = credits
    ? completed.reduce((n, r) => n + r.score! * r.credits, 0) / credits
    : null;
  const gpa = credits
    ? completed.reduce((n, r) => n + gradePoint(r.score!) * r.credits, 0) / credits
    : null;
  const distribution = [
    { label: '80–100', min: 80, max: 100 },
    { label: '70–79', min: 70, max: 80 },
    { label: '60–69', min: 60, max: 70 },
    { label: '50–59', min: 50, max: 60 },
    { label: '低於 50', min: 0, max: 50 },
  ].map((b, i) => ({
    ...b,
    count: completed.filter(
      (r) => r.score! >= b.min && (i === 0 ? r.score! <= 100 : r.score! < b.max),
    ).length,
  }));
  return {
    gpa,
    average,
    credits,
    count: completed.length,
    pending: rows.filter((r) => r.score === null).length,
    distribution,
  };
}
export function gradeTrend(terms: Record<string, Grade[]>) {
  return Object.keys(terms)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((term) => ({ term, ...analyzeGrades(terms[term]) }));
}
