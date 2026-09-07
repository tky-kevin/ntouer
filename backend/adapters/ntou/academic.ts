import { load } from 'cheerio';
import type { AcademicSnapshot, Course, Grade } from '../../../packages/contracts/index.ts';
import { AisSession, ProtocolError, aisUrl } from './http.ts';
import { formFields, requireAuthenticated } from './forms.ts';
import { openMenu } from './menu.ts';

export function parseCourseList(html: string) {
  const $ = load(html); const rows = $('#DataGrid tr').toArray();
  if (!rows.length) throw new ProtocolError('COURSE_LIST_CHANGED');
  const headers = $(rows[0]).children('th,td').toArray().map(e => $(e).text().trim());
  const names = ['課號', '課名', '授課老師', '學分'];
  if (!names.every(name => headers.includes(name))) throw new ProtocolError('COURSE_LIST_CHANGED');
  const courses = new Map<string, { code: string; title: string; teacher: string; credits: number }>();
  for (const row of rows.slice(1)) {
    const cells = $(row).children('td').toArray().map(e => $(e).text().trim());
    if (cells.length !== headers.length) continue;
    const read = (name: string) => cells[headers.indexOf(name)];
    const code = read('課號'), credits = Number(read('學分'));
    if (!code || !Number.isFinite(credits)) throw new ProtocolError('COURSE_LIST_CHANGED');
    courses.set(code, { code, title: read('課名'), teacher: read('授課老師'), credits });
  }
  return courses;
}
export function parseSchedule(html: string, list: ReturnType<typeof parseCourseList>) {
  const $ = load(html); const rows = $('#table2 tr').toArray();
  if (rows.length < 2) throw new ProtocolError('TIMETABLE_CHANGED');
  const courses: Course[] = [], slots: NonNullable<AcademicSnapshot['scheduleSlots']> = [];
  for (const row of rows.slice(1)) {
    const cells = $(row).children('td').toArray();
    const time = $(cells[0]).text().match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    if (!time || cells.length !== 8) throw new ProtocolError('TIMETABLE_CHANGED');
    const [, start, end] = time;
    slots.push({ label: $(cells[0]).text().split(start)[0].trim(), start, end });
    for (let column = 1; column < cells.length; column++) {
      for (const anchor of $(cells[column]).find('a').toArray()) {
        const parts = ($(anchor).html() || '').split(/<br\s*\/?\s*>/i).map(text => load(text).text().trim());
        if (parts.length !== 5) throw new ProtocolError('TIMETABLE_CHANGED');
        const course = list.get(parts[1]);
        if (!course || course.title !== parts[0]) throw new ProtocolError('TIMETABLE_CHANGED');
        // Observed: title / code / department / section / classroom; Mon..Sun columns.
        courses.push({ ...course, id: `${course.code}-${column}-${start}`, day: column % 7, start, end, room: parts[4] });
      }
    }
  }
  return { courses, slots };
}
export function parseGrades(html: string, username: string): { terms: Record<string, Grade[]>; status: NonNullable<AcademicSnapshot['gradesStatus']> } {
  const $ = load(html);
  if ($('#M_STNO').text().trim().toUpperCase() !== username.toUpperCase()) throw new ProtocolError('STUDENT_IDENTITY_MISMATCH');
  // This authorized account currently returns no grade grid. Do not invent rows or a parser
  // for unobserved score columns. Fail explicitly when a nonempty layout is encountered.
  if ($('.dataTables_wrapper table').length) return { terms: {}, status: 'unavailable' };
  if (!$('#M_AVG_MARK').length || !$('#M_CRD').length) throw new ProtocolError('GRADES_CHANGED');
  return { terms: {}, status: 'no_records_returned' };
}
export async function academicSnapshot(session: AisSession, username: string): Promise<AcademicSnapshot> {
  // Sequential requests: the upstream stores query/view state in the same ASP.NET session.
  const timetable = await openMenu(session, ['教務系統', '選課系統', '學生個人選課清單課表列印']);
  const fields = formFields(timetable.html);
  const year = fields.get('Q_AYEAR'), semester = fields.get('Q_SMS');
  if (!year || !semester) throw new ProtocolError('TERM_CHANGED');
  fields.set('QUERY_BTN1', '選課清單');
  const listPage = await session.page(timetable.url, fields); requireAuthenticated(listPage);
  const list = parseCourseList(listPage.html);
  const scheduleFields = formFields(listPage.html); scheduleFields.set('QUERY_BTN3', '選課課表');
  const schedulePage = await session.page(timetable.url, scheduleFields); requireAuthenticated(schedulePage);
  const schedule = parseSchedule(schedulePage.html, list);
  let grades: ReturnType<typeof parseGrades> = { terms: {}, status: 'unavailable' };
  try {
    const entry = await openMenu(session, ['教務系統', '成績系統', '查詢各式成績']);
    const queryFields = formFields(entry.html); queryFields.set('QUERY_TYPE', 'RB_TYPE_3'); queryFields.set('QUERY_BTN1', '查詢');
    const query = await session.page(entry.url, queryFields); requireAuthenticated(query);
    const $ = load(query.html); const ownDetail = $('#DataGrid td[onclick]').toArray().find(e => ($(e).attr('onclick') || '').includes(`STNO|${username.toUpperCase()}'`));
    if (!ownDetail) throw new ProtocolError('STUDENT_IDENTITY_MISMATCH');
    const scripts = $('script').toArray().map(e => $(e).text()).join('\n');
    const view = /viewpage\s*=\s*['"]([^'"]+)/.exec(scripts)?.[1];
    if (!view) throw new ProtocolError('GRADES_CHANGED');
    const detail = await session.page(aisUrl(view, query.url).href, new URLSearchParams({ Mode: 'DETAIL', STNO: username.toUpperCase(), QUERY_TYPE: '3' }));
    requireAuthenticated(detail); grades = parseGrades(detail.html, username);
  } catch (error) {
    if (error instanceof ProtocolError && ['SESSION_EXPIRED', 'STUDENT_IDENTITY_MISMATCH'].includes(error.code)) throw error;
  }
  const referenceDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return { source: 'ntou', referenceDate, term: { id: `${year}-${semester}`, start: null, end: null }, courses: schedule.courses,
    calendarEvents: [], gradeTerms: grades.terms, gradesStatus: grades.status, scheduleSlots: schedule.slots };
}
