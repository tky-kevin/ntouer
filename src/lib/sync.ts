import type {
  AcademicSnapshot,
  AcademicPart,
  SyncSection,
} from "../../packages/contracts";
export function localSnapshot(): AcademicSnapshot {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [year, month] = date.split("-").map(Number);
  return {
    source: "local",
    referenceDate: date,
    term: {
      id: `${year - 1911 - (month < 8 ? 1 : 0)}-${month >= 2 && month < 8 ? 2 : 1}`,
      start: null,
      end: null,
    },
    courses: [],
    enrolledCourses: [],
    calendarEvents: [],
    gradeTerms: {},
  };
}
export const sectionForView = (view: string): SyncSection =>
  view === "grades" ? "grades" : view === "calendar" ? "calendar" : "courses";

export function historicalTerms(snapshot: AcademicSnapshot, cached: string[] = []): string[] {
  return [...new Set([...Object.keys(snapshot.gradeTerms), ...cached])]
    .filter(term => /^\d{3}-[1-4]$/.test(term) && term !== snapshot.term.id)
    .sort((a, b) => b.localeCompare(a, undefined, {numeric: true}));
}
export function mergePart(
  snapshot: AcademicSnapshot,
  part: AcademicPart,
): AcademicSnapshot {
  const { section, ...patch } = part;
  // A timetable refresh does not discard independently fetched calendar bounds.
  if (section === "courses" && patch.term?.id === snapshot.term.id)
    patch.term = {
      ...patch.term,
      start: snapshot.term.start,
      end: snapshot.term.end,
    };
  if (section === "courses" && patch.term?.id !== snapshot.term.id) {
    patch.calendar = undefined;
    patch.calendarEvents = [];
  }
  return {
    ...snapshot,
    ...patch,
    source: section === "calendar" ? snapshot.source : "ntou",
  };
}
