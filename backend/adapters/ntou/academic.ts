import { load } from 'cheerio';
import { parseGrades, queryGrades } from './grades.ts';
export { parseGrades } from './grades.ts';
import { loadCalendar } from '../calendar.ts';
import type { AcademicSnapshot, TimetableData } from '../../../packages/contracts/index.ts';
import { AisSession, ProtocolError } from './http.ts';
import { formFields, requireAuthenticated } from './forms.ts';
import { openMenu } from './menu.ts';
import { loadCourseList, resolveSchedule } from './timetable.ts';
export { parseCourseList, parseSchedule } from './timetable.ts';

export async function academicTimetable(
  session: AisSession,
  term?: string,
  requestId?: string,
  includeCalendar = true,
  calendarTransport: typeof fetch = fetch,
): Promise<TimetableData> {
  // Sequential requests: the upstream stores query/view state in the same ASP.NET session.
  const timetable = await openMenu(session, ['教務系統', '選課系統', '學生個人選課清單課表列印']);
  const fields = formFields(timetable.html);
  selectTimetableTerm(timetable.html, fields, term);
  const year = fields.get('Q_AYEAR'),
    semester = fields.get('Q_SMS');
  if (!year || !semester) throw new ProtocolError('TERM_CHANGED');
  fields.set('QUERY_BTN1', '選課清單');
  const listPage = await session.page(timetable.url, fields);
  requireAuthenticated(listPage);
  const selected = formFields(listPage.html);
  if (selected.get('Q_AYEAR') !== year || selected.get('Q_SMS') !== semester)
    throw new ProtocolError('TIMETABLE_TERM_MISMATCH');
  const { list, page: completeListPage } = await loadCourseList(session, listPage);
  const scheduleFields = formFields(completeListPage.html);
  scheduleFields.set('QUERY_BTN3', '選課課表');
  const schedulePage = await session.page(timetable.url, scheduleFields);
  requireAuthenticated(schedulePage);
  const schedule = await resolveSchedule(session, schedulePage.html, list, Date.now, requestId);
  const calendar = includeCalendar
    ? await loadCalendar(`${year}-${semester}`, calendarTransport)
    : null;
  return {
    calendarEvents: calendar?.events ?? [],
    term: { id: `${year}-${semester}`, start: calendar?.start ?? null, end: calendar?.end ?? null },
    courses: schedule.courses,
    enrolledCourses: [...list.values()],
    timetable: {
      status: schedule.ignoredCells ? 'partial' : 'available',
      ignoredCells: schedule.ignoredCells,
      reconciledCells: schedule.reconciledCells,
    },
    scheduleSlots: schedule.slots,
    syncedAt: new Date().toISOString(),
    calendar: calendar
      ? {
          status: 'available',
          delivery: calendar.delivery,
          sourceUrl: calendar.sourceUrl,
          checkedAt: calendar.checkedAt,
          excludedDates: calendar.excludedDates,
        }
      : { status: 'unavailable', excludedDates: [] },
  };
}
export async function academicSnapshot(
  session: AisSession,
  username: string,
  requestId?: string,
  calendarTransport: typeof fetch = fetch,
): Promise<AcademicSnapshot> {
  const schedule = await academicTimetable(session, undefined, requestId, true, calendarTransport);
  let grades: ReturnType<typeof parseGrades> = { terms: {}, status: 'unavailable' };
  try {
    grades = await queryGrades(session, username);
  } catch (error) {
    if (
      error instanceof ProtocolError &&
      ['SESSION_EXPIRED', 'STUDENT_IDENTITY_MISMATCH'].includes(error.code)
    )
      throw error;
  }
  const referenceDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return {
    ...schedule,
    source: 'ntou',
    referenceDate,
    gradeTerms: grades.terms,
    gradesStatus: grades.status,
  };
}

export function selectTimetableTerm(html: string, fields: URLSearchParams, term?: string) {
  if (!term) return;
  if (!/^\d{3}-[1-4]$/.test(term)) throw new ProtocolError('TIMETABLE_TERM_INVALID');
  const [year, semester] = term.split('-'),
    $ = load(html);
  for (const [name, value] of [
    ['Q_AYEAR', year],
    ['Q_SMS', semester],
  ]) {
    if (
      !$(`select[name=${name}] option`)
        .toArray()
        .some((o) => $(o).attr('value') === value)
    )
      throw new ProtocolError('TIMETABLE_TERM_INVALID');
    fields.set(name, value);
  }
}

export async function academicPart(
  session: AisSession,
  username: string,
  section: 'courses' | 'grades',
  requestId: string,
) {
  if (section === 'grades') {
    const grades = await queryGrades(session, username);
    if (grades.status === 'unavailable') throw new ProtocolError('GRADES_CHANGED');
    return { gradeTerms: grades.terms, gradesStatus: grades.status };
  }
  const { calendar, calendarEvents, ...data } = await academicTimetable(
    session,
    undefined,
    requestId,
    false,
  );
  return data;
}
