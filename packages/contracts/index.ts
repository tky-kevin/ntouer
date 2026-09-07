export type Course = { id: string; title: string; room: string; teacher: string; day: number; start: string; end: string; credits: number };
export type CampusEvent = { id: string; title: string; date: string; start: string; end: string; room: string; category: '校務' | '活動' | '個人'; description: string };
export type Grade = { title: string; credits: number; score: number; type: string };
export type AcademicSnapshot = {
  source: 'demo' | 'ntou';
  referenceDate: string;
  term: { id: string; start: string; end: string };
  courses: Course[];
  calendarEvents: CampusEvent[];
  gradeTerms: Record<string, Grade[]>;
};
export type ApiErrorCode = 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' | 'UPSTREAM_NOT_CONFIGURED' | 'INTERNAL_ERROR';
export type ApiResult<T> = { data: T; requestId: string } | { error: { code: ApiErrorCode; message: string }; requestId: string };
export type ProtocolCheck = { status: 'healthy' | 'unhealthy' | 'not_configured'; code: string; checkedAt: string; scope: 'public-entry' };
