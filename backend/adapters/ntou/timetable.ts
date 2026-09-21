import { load } from 'cheerio';
import type {
  AcademicSnapshot,
  Course,
  EnrolledCourse,
} from '../../../packages/contracts/index.ts';
import { AisSession, ProtocolError, type AisPage } from './http.ts';
import { formFields, requireAuthenticated } from './forms.ts';

export async function loadCourseList(session: AisSession, first: AisPage) {
  const $ = load(first.html);
  const totalText = $('#PC_TotalRow').text().trim(),
    pagesText = $('#PC_TotalPage').text().trim();
  const list = parseCourseList(first.html);
  if (!totalText && !pagesText) return { list, page: first };
  const total = Number(totalText),
    pages = Number(pagesText);
  if (
    !/^\d+$/.test(totalText) ||
    !/^\d+$/.test(pagesText) ||
    total > 100 ||
    pages < 1 ||
    pages > 10
  )
    throw new ProtocolError('COURSE_LIST_PAGING_CHANGED');
  let page = first;
  for (let number = 2; number <= pages; number++) {
    const fields = formFields(page.html);
    fields.set('__EVENTTARGET', 'ReQuery');
    fields.set('__EVENTARGUMENT', '');
    fields.set('PC$PageNo', String(number));
    fields.set('ActivePageControl', 'PC');
    page = await session.page(page.url, fields);
    requireAuthenticated(page);
    const next = load(page.html);
    if (
      String(next('#PC_PageNo').val()) !== String(number) ||
      next('#PC_TotalRow').text().trim() !== totalText ||
      next('#PC_TotalPage').text().trim() !== pagesText
    )
      throw new ProtocolError('COURSE_LIST_PAGING_CHANGED');
    for (const [key, course] of parseCourseList(page.html)) {
      if (list.has(key)) throw new ProtocolError('COURSE_LIST_PAGING_CHANGED');
      list.set(key, course);
    }
  }
  if (list.size !== total) throw new ProtocolError('COURSE_LIST_INCOMPLETE');
  return { list, page };
}

const section = (value: string) => value.replace(/[\s年班]/g, '').toUpperCase();
const classOnly = (value: string) => section(value).replace(/^[0-9一二三四五六七八九十]+/, '');
export function parseCourseList(html: string): Map<string, EnrolledCourse> {
  const $ = load(html),
    rows = $('#DataGrid tr').toArray();
  if (!rows.length) throw new ProtocolError('COURSE_LIST_CHANGED');
  const headers = $(rows[0])
    .children('th,td')
    .toArray()
    .map((e) => $(e).text().trim());
  if (!['課號', '課名', '授課老師', '學分'].every((name) => headers.includes(name)))
    throw new ProtocolError('COURSE_LIST_CHANGED');
  const courses = new Map<string, EnrolledCourse>();
  for (const row of rows.slice(1)) {
    const cells = $(row)
      .children('td')
      .toArray()
      .map((e) => $(e).text().trim());
    if (cells.length !== headers.length) continue;
    const read = (name: string) => cells[headers.indexOf(name)] || '';
    const code = read('課號'),
      credits = Number(read('學分'));
    if (!code || !Number.isFinite(credits)) throw new ProtocolError('COURSE_LIST_CHANGED');
    const classId = section(read('開課班別') || read('年級班別'));
    const openingId = read('開課序號'); // Do not mistake the row-number 序號 for an opening identity.
    const id = openingId || `${code}:${classId}`;
    if (courses.has(id)) throw new ProtocolError('COURSE_LIST_AMBIGUOUS');
    courses.set(id, {
      id,
      code,
      title: read('課名'),
      teacher: read('授課老師'),
      credits,
      ...(classId ? { section: classId } : {}),
      ...(openingId ? { openingId } : {}),
    });
  }
  return courses;
}

type Cell = {
  index: number;
  code: string;
  title: string;
  section: string;
  detailKey?: string;
  day: number;
  start: string;
  end: string;
  room: string;
};
const meeting = (course: EnrolledCourse, cell: Cell): Course => ({
  ...course,
  id: `${course.id}-${cell.day}-${cell.start}`,
  day: cell.day,
  start: cell.start,
  end: cell.end,
  room: cell.room,
});
export function parseSchedule(html: string, list: Map<string, EnrolledCourse>) {
  const $ = load(html),
    rows = $('#table2 tr').toArray();
  if (rows.length < 2) throw new ProtocolError('TIMETABLE_CHANGED');
  const courses: Course[] = [],
    slots: NonNullable<AcademicSnapshot['scheduleSlots']> = [],
    unresolved: Cell[] = [];
  let index = 0;
  for (const row of rows.slice(1)) {
    const cells = $(row).children('td').toArray();
    const time = $(cells[0])
      .text()
      .match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    if (!time || cells.length !== 8) throw new ProtocolError('TIMETABLE_CHANGED');
    const [, start, end] = time;
    slots.push({ label: $(cells[0]).text().split(start)[0].trim(), start, end });
    for (let column = 1; column < cells.length; column++) {
      for (const anchor of $(cells[column]).find('a').toArray()) {
        const parts = ($(anchor).html() || '')
          .split(/<br\s*\/?\s*>/i)
          .map((text) => load(text).text().trim());
        if (parts.length !== 5) throw new ProtocolError('TIMETABLE_CHANGED');
        const detailKey = /^javascript:fn_open\(["']([A-Za-z0-9]{1,32})["']\);?$/.exec(
          $(anchor).attr('href') || '',
        )?.[1];
        const cell: Cell = {
          index: index++,
          title: parts[0],
          code: parts[1],
          section: section(parts[3]),
          day: column % 7,
          start,
          end,
          room: parts[4],
          detailKey,
        };
        const matches = [...list.values()].filter(
          (course) =>
            course.code === cell.code &&
            course.title === cell.title &&
            (!course.section || classOnly(course.section) === classOnly(cell.section)),
        );
        if (matches.length === 1) courses.push(meeting(matches[0], cell));
        else unresolved.push(cell);
      }
    }
  }
  return { courses, slots, unresolved };
}

type Detail = { openingId: string; code: string; section: string };
export function parseCourseDetail(html: string): Detail {
  const $ = load(html);
  const openingId = String($('#M_PKNO').val() || '').trim();
  const code = $('#M_COSID').text().trim(),
    classId = section($('#M_GRADE').text());
  if (!/^[A-Za-z0-9]{1,32}$/.test(openingId) || !/^[A-Za-z0-9]{1,32}$/.test(code) || !classId)
    throw new ProtocolError('COURSE_DETAIL_CHANGED');
  return { openingId, code, section: classId };
}
export function matchCourseDetail(
  detail: Detail,
  list: Map<string, EnrolledCourse>,
): EnrolledCourse | null {
  const enrolled = [...list.values()];
  const byOpening = enrolled.filter((course) => course.openingId === detail.openingId);
  if (byOpening.length === 1) return byOpening[0];
  if (byOpening.length > 1) return null;
  const byCode = enrolled.filter(
    (course) =>
      course.code === detail.code && course.section && section(course.section) === detail.section,
  );
  return byCode.length === 1 ? byCode[0] : null;
}

export async function resolveSchedule(
  session: AisSession,
  html: string,
  list: Map<string, EnrolledCourse>,
  now: () => number = Date.now,
  requestId?: string,
) {
  const parsed = parseSchedule(html, list);
  const resolved = new Map<string, { course: EnrolledCourse | null; reason: string }>();
  const deadline = now() + 12000;
  let ignoredCells = 0,
    reconciledCells = 0;
  for (const cell of parsed.unresolved) {
    let result = cell.detailKey ? resolved.get(cell.detailKey) : undefined;
    if (!result) {
      result = { course: null, reason: 'DETAIL_REFERENCE_MISSING' };
      if (cell.detailKey) {
        result.reason = 'DETAIL_BUDGET_EXCEEDED';
        if (resolved.size < 8 && now() < deadline) {
          try {
            // Fixed read-only detail endpoint. Never evaluate upstream JavaScript or follow arbitrary hrefs.
            const page = await session.page(
              `/Application/TKE/TKE22/TKE2240_03.aspx?PKNO=${encodeURIComponent(cell.detailKey)}`,
              undefined,
              Math.max(1, Math.min(4000, deadline - now())),
            );
            requireAuthenticated(page);
            result.course = matchCourseDetail(parseCourseDetail(page.html), list);
            result.reason = result.course
              ? 'DETAIL_RECONCILED'
              : 'DETAIL_NOT_ENROLLED_OR_AMBIGUOUS';
          } catch (error) {
            if (error instanceof ProtocolError && error.code === 'SESSION_EXPIRED') throw error;
            result.reason =
              error instanceof ProtocolError && error.code === 'COURSE_DETAIL_CHANGED'
                ? 'DETAIL_CHANGED'
                : 'DETAIL_UNAVAILABLE';
          }
        }
        resolved.set(cell.detailKey, result);
      }
    }
    if (result.course) {
      parsed.courses.push(meeting(result.course, cell));
      reconciledCells++;
    } else ignoredCells++;
    // No account, course code/title, detail URL, cookie or raw HTML in telemetry.
    console.log(
      JSON.stringify({
        event: 'timetable_reconciliation',
        requestId,
        cellIndex: cell.index,
        code: result.reason,
        outcome: result.course ? 'reconciled' : 'ignored',
      }),
    );
  }
  parsed.courses.sort((a, b) => a.start.localeCompare(b.start) || a.day - b.day);
  return { courses: parsed.courses, slots: parsed.slots, ignoredCells, reconciledCells };
}
