import type { AcademicSnapshot } from '../../packages/contracts/index.ts';
import type { Workspace } from '../platform/workspace-model.ts';

export type ResourceState = 'content' | 'loading' | 'sign-in' | 'empty';

/** Cached content wins over background work; all other page states are mutually exclusive. */
export function resourceState({
  hasContent,
  pending,
  authenticated,
}: {
  hasContent: boolean;
  pending: boolean;
  authenticated: boolean;
}): ResourceState {
  if (hasContent) return 'content';
  if (pending) return 'loading';
  return authenticated ? 'empty' : 'sign-in';
}

/** A local placeholder is not a fetched timetable, including after another section succeeds. */
export function hasTimetableContent(
  snapshot: AcademicSnapshot | undefined,
  workspace: Workspace,
  term: string,
): boolean {
  return Boolean(
    snapshot?.timetable ||
    snapshot?.source === 'demo' ||
    snapshot?.courses.length ||
    snapshot?.enrolledCourses?.length ||
    workspace.timetables?.[term] ||
    workspace.courses.some((course) => course.id.startsWith(`${term}:`)),
  );
}
