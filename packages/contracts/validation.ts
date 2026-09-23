import type { AcademicPart, AcademicSnapshot, SyncSection, TimetableData } from './index.ts';

type RecordValue = Record<string, unknown>;
export const record = (v: unknown): v is RecordValue =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;
export const isoDate = (v: unknown): v is string =>
  text(v) &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const time = (v: unknown): v is string => text(v) && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isGradeScore = (v: unknown): v is number => number(v) && v >= 0 && v <= 100;
const enumValue = (value: unknown, allowed: readonly string[]) =>
  typeof value === 'string' && allowed.includes(value);
const positive = (v: unknown): v is number => number(v) && v >= 0;
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const list = (v: unknown, check: (v: unknown) => boolean, max = 10000) =>
  Array.isArray(v) && v.length <= max && v.every(check);
const timestamp = (v: unknown) => text(v, 100) && Number.isFinite(Date.parse(v));
const accountIdentity = (v: unknown): v is string => text(v, 100) && !!v.trim() && v !== 'local';
export const isLoginResult = (v: unknown) =>
  record(v) && v.authenticated === true && accountIdentity(v.profileId);
export const isSessionState = (v: unknown) =>
  record(v) &&
  (v.authenticated === false
    ? v.profileId === undefined && v.sessionExpiresAt === undefined
    : isLoginResult(v) && optional(v.sessionExpiresAt, timestamp));
const url = (v: unknown) => text(v) && /^https:\/\//.test(v);
const term = (v: unknown) =>
  record(v) &&
  text(v.id, 30) &&
  /^\d{3}-[1-4]$/.test(v.id) &&
  (v.start === null || isoDate(v.start)) &&
  (v.end === null || isoDate(v.end)) &&
  !(typeof v.start === 'string' && typeof v.end === 'string' && v.start > v.end);
export const isCourse = (v: unknown) =>
  record(v) &&
  text(v.id, 200) &&
  optional(v.code, text) &&
  text(v.title) &&
  text(v.teacher) &&
  text(v.room) &&
  number(v.day) &&
  Number.isInteger(v.day) &&
  v.day >= 0 &&
  v.day <= 6 &&
  time(v.start) &&
  time(v.end) &&
  v.end > v.start &&
  positive(v.credits);
const enrolled = (v: unknown) =>
  record(v) &&
  ['id', 'code', 'title', 'teacher'].every((k) => text(v[k])) &&
  positive(v.credits) &&
  optional(v.section, text) &&
  optional(v.openingId, text);
export const isCampusEvent = (v: unknown) =>
  record(v) &&
  text(v.id, 200) &&
  text(v.title) &&
  isoDate(v.date) &&
  optional(v.endDate, (d) => isoDate(d) && d >= (v.date as string)) &&
  optional(v.sourceUrl, url) &&
  (v.start === '' || time(v.start)) &&
  (v.end === '' || time(v.end)) &&
  text(v.room) &&
  text(v.description, 20000) &&
  enumValue(v.category, ['校務', '活動', '個人']);
const grade = (v: unknown) =>
  record(v) &&
  text(v.title) &&
  text(v.type) &&
  positive(v.credits) &&
  (v.score === null || isGradeScore(v.score)) &&
  optional(v.temporaryScore, (s) => s === null || isGradeScore(s)) &&
  ['code', 'scoreLabel', 'temporaryScoreLabel'].every((k) => optional(v[k], text));
const gradeTerms = (v: unknown) =>
  record(v) &&
  Object.keys(v).length <= 100 &&
  Object.entries(v).every(([k, rows]) => /^\d{3}-[1-4]$/.test(k) && list(rows, grade, 1000));
const calendar = (v: unknown) =>
  record(v) &&
  enumValue(v.status, ['available', 'unavailable']) &&
  optional(v.delivery, (d) => d === 'live' || d === 'verified-copy') &&
  optional(v.sourceUrl, url) &&
  optional(v.checkedAt, timestamp) &&
  list(v.excludedDates, isoDate);
const timetable = (v: unknown) =>
  record(v) &&
  enumValue(v.status, ['available', 'partial']) &&
  [v.ignoredCells, v.reconciledCells].every((n) => positive(n) && Number.isInteger(n));
const slots = (v: unknown) =>
  list(
    v,
    (s) => record(s) && text(s.label, 30) && time(s.start) && time(s.end) && s.end > s.start,
    50,
  );
const fields: Record<string, (v: unknown) => boolean> = {
  profileId: (v) => text(v, 100) && !!v,
  source: (v) => enumValue(v, ['demo', 'ntou', 'local']),
  referenceDate: isoDate,
  term,
  courses: (v) => list(v, isCourse),
  enrolledCourses: (v) => list(v, enrolled),
  timetable,
  calendarEvents: (v) => list(v, isCampusEvent),
  gradeTerms,
  scheduleSlots: slots,
  syncedAt: timestamp,
  sessionExpiresAt: timestamp,
  calendar,
  gradesStatus: (v) => enumValue(v, ['available', 'no_records_returned', 'unavailable']),
};
function validFields(v: RecordValue) {
  return Object.entries(fields).every(([k, check]) => optional(v[k], check));
}
export function isSnapshot(v: unknown): v is AcademicSnapshot {
  return (
    record(v) &&
    ['source', 'referenceDate', 'term', 'courses', 'calendarEvents', 'gradeTerms'].every((k) =>
      fields[k](v[k]),
    ) &&
    validFields(v)
  );
}
export function isTimetable(v: unknown): v is TimetableData {
  return (
    record(v) &&
    ['term', 'courses', 'calendarEvents'].every((k) => fields[k](v[k])) &&
    validFields(v)
  );
}
const sectionFields = {
  courses: [
    'profileId',
    'term',
    'courses',
    'enrolledCourses',
    'timetable',
    'scheduleSlots',
    'syncedAt',
  ],
  grades: ['profileId', 'gradeTerms', 'gradesStatus', 'syncedAt'],
  calendar: ['term', 'calendar', 'calendarEvents', 'syncedAt'],
};
// A section owns only its fields; extra response keys cannot overwrite another section.
export function selectPart(v: AcademicPart): AcademicPart {
  return Object.fromEntries([
    ['section', v.section],
    ...sectionFields[v.section]
      .filter((k) => v[k as keyof AcademicPart] !== undefined)
      .map((k) => [k, v[k as keyof AcademicPart]]),
  ]) as AcademicPart;
}
export function isPart(v: unknown, section: SyncSection): v is AcademicPart {
  if (!record(v) || v.section !== section || !validFields(v)) return false;
  const required =
    section === 'courses'
      ? ['term', 'courses']
      : section === 'grades'
        ? ['gradeTerms']
        : ['term', 'calendarEvents'];
  return required.every((k) => fields[k](v[k]));
}
