import type { AcademicSnapshot } from '../../packages/contracts/index.ts';
import type { Workspace } from '../platform/workspace-model.ts';

// A local reminder convention, never proof of an available academic record.
export function estimatedSemester(date: string) {
  const [year, month] = date.split('-').map(Number);
  return `${year - 1911 - (month < 8 ? 1 : 0)}-${month >= 2 && month < 8 ? 2 : 1}`;
}

export function semesterUpdateHint(snapshot: AcademicSnapshot, today: string) {
  if (snapshot.source !== 'ntou' || !/^\d{3}-[12]$/.test(snapshot.term.id)) return null;
  const expected = estimatedSemester(today);
  return snapshot.term.id < expected ? expected : null;
}

export function timetableTerms(snapshot: AcademicSnapshot, workspace: Workspace) {
  return [
    ...new Set([
      snapshot.term.id,
      ...Object.keys(snapshot.gradeTerms),
      ...Object.keys(workspace.timetables || {}),
      ...workspace.courses.map((c) => c.id.split(':')[0]),
    ]),
  ]
    .filter((id) => /^\d{3}-[1-4]$/.test(id))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}
export function selectedTerm(stored: string, terms: string[], fallback: string) {
  return terms.includes(stored) ? stored : terms.includes(fallback) ? fallback : terms[0] || '';
}
export function timetableSnapshot(
  term: string,
  snapshot: AcademicSnapshot,
  workspace: Workspace,
): AcademicSnapshot | undefined {
  if (term === snapshot.term.id) return snapshot;
  const record = workspace.timetables?.[term];
  if (record)
    return {
      source: snapshot.source,
      referenceDate: snapshot.referenceDate,
      gradeTerms: snapshot.gradeTerms,
      ...record,
    };
  if (workspace.courses.some((c) => c.id.startsWith(`${term}:`)))
    return {
      source: 'local',
      referenceDate: snapshot.referenceDate,
      term: { id: term, start: null, end: null },
      courses: [],
      enrolledCourses: [],
      calendarEvents: [],
      gradeTerms: {},
    };
}
