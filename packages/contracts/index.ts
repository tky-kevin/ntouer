export type Course = { id: string; code?: string; title: string; room: string; teacher: string; day: number; start: string; end: string; credits: number };
export type CampusEvent = { id: string; title: string; date: string; endDate?: string; sourceUrl?: string; start: string; end: string; room: string; category: '校務' | '活動' | '個人'; description: string };
export type Grade = { code?: string; title: string; credits: number; score: number | null; scoreLabel?: string; type: string };
export type AcademicSnapshot = {
  source: 'demo' | 'ntou';
  referenceDate: string;
  term: { id: string; start: string | null; end: string | null };
  courses: Course[];
  calendarEvents: CampusEvent[];
  gradeTerms: Record<string, Grade[]>;
  scheduleSlots?: { label: string; start: string; end: string }[];
  syncedAt?: string;
  sessionExpiresAt?: string;
  calendar?: { status: 'available' | 'unavailable'; delivery?: 'live' | 'verified-copy'; sourceUrl?: string; checkedAt?: string; excludedDates: string[] };
  gradesStatus?: 'available' | 'no_records_returned' | 'unavailable';
};
export type ApiErrorCode = 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' | 'UPSTREAM_NOT_CONFIGURED' | 'INTERNAL_ERROR' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'INVALID_REQUEST' | 'RATE_LIMITED' | 'LOGIN_REJECTED' | 'CAPTCHA_FAILED' | 'UPSTREAM_UNAVAILABLE';
export type ApiResult<T> = { data: T; requestId: string } | { error: { code: ApiErrorCode; message: string }; requestId: string };
export type ProtocolCheck = { status: 'healthy' | 'unhealthy' | 'not_configured'; code: string; checkedAt: string; scope: 'public-entry' };
