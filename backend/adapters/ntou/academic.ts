import { parseGrades, queryGrades } from './grades.ts';
export { parseGrades } from './grades.ts';
import { loadCalendar } from '../calendar.ts';
import type { AcademicSnapshot } from '../../../packages/contracts/index.ts';
import { AisSession, ProtocolError } from './http.ts';
import { formFields, requireAuthenticated } from './forms.ts';
import { openMenu } from './menu.ts';
import { loadCourseList, resolveSchedule } from './timetable.ts';
export { parseCourseList, parseSchedule } from './timetable.ts';

export async function academicSnapshot(session: AisSession, username: string, requestId?: string): Promise<AcademicSnapshot> {
  // Sequential requests: the upstream stores query/view state in the same ASP.NET session.
  const timetable = await openMenu(session, ['教務系統', '選課系統', '學生個人選課清單課表列印']);
  const fields = formFields(timetable.html);
  const year = fields.get('Q_AYEAR'), semester = fields.get('Q_SMS');
  if (!year || !semester) throw new ProtocolError('TERM_CHANGED');
  fields.set('QUERY_BTN1', '選課清單');
  const listPage = await session.page(timetable.url, fields); requireAuthenticated(listPage);
  const { list, page: completeListPage } = await loadCourseList(session, listPage);
  const scheduleFields = formFields(completeListPage.html); scheduleFields.set('QUERY_BTN3', '選課課表');
  const schedulePage = await session.page(timetable.url, scheduleFields); requireAuthenticated(schedulePage);
  const schedule = await resolveSchedule(session, schedulePage.html, list, Date.now, requestId);
  let grades: ReturnType<typeof parseGrades> = { terms: {}, status: 'unavailable' };
  try {
    grades = await queryGrades(session, username);
  } catch (error) {
    if (error instanceof ProtocolError && ['SESSION_EXPIRED', 'STUDENT_IDENTITY_MISMATCH'].includes(error.code)) throw error;
  }
  const calendar = await loadCalendar(`${year}-${semester}`);
  const referenceDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return { source: 'ntou', referenceDate, term: { id: `${year}-${semester}`, start: calendar?.start ?? null, end: calendar?.end ?? null }, courses: schedule.courses, enrolledCourses: [...list.values()], timetable: { status: schedule.ignoredCells ? 'partial' : 'available', ignoredCells: schedule.ignoredCells, reconciledCells: schedule.reconciledCells },
    syncedAt: new Date().toISOString(), calendar: calendar ? { status: 'available', delivery: calendar.delivery, sourceUrl: calendar.sourceUrl, checkedAt: calendar.checkedAt, excludedDates: calendar.excludedDates } : { status: 'unavailable', excludedDates: [] },
    calendarEvents: calendar?.events ?? [], gradeTerms: grades.terms, gradesStatus: grades.status, scheduleSlots: schedule.slots };
}
