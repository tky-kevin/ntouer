import type { AcademicSnapshot } from '../../packages/contracts/index.ts';
import { calendarEvents, courses, DEMO_TODAY, gradeTerms, TERM_START, TERM_END } from './demo.ts';

export interface AcademicAdapter {
  snapshot(): Promise<AcademicSnapshot>;
}
export const demoAdapter: AcademicAdapter = {
  async snapshot() {
    return {
      source: 'demo',
      referenceDate: DEMO_TODAY,
      term: { id: '115-1', start: TERM_START, end: TERM_END },
      courses,
      calendarEvents,
      gradeTerms,
    };
  },
};
// The real adapter must be implemented from observed, authorized protocol traces.
// Do not silently substitute demo data when a real session fails.
