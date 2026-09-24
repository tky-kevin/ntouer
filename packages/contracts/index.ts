export type Course = {
  id: string;
  code?: string;
  title: string;
  room: string;
  teacher: string;
  day: number;
  start: string;
  end: string;
  credits: number;
};
export type EnrolledCourse = {
  id: string;
  code: string;
  title: string;
  teacher: string;
  credits: number;
  section?: string;
  openingId?: string;
};
export type CampusEvent = {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  sourceUrl?: string;
  start: string;
  end: string;
  room: string;
  category: '校務' | '活動' | '個人';
  description: string;
};
export type Grade = {
  code?: string;
  title: string;
  credits: number;
  score: number | null;
  scoreLabel?: string;
  temporaryScore?: number | null;
  temporaryScoreLabel?: string;
  type: string;
};
export type AcademicSnapshot = {
  profileId?: string;
  source: 'demo' | 'ntou' | 'local';
  referenceDate: string;
  term: { id: string; start: string | null; end: string | null };
  courses: Course[];
  enrolledCourses?: EnrolledCourse[];
  timetable?: { status: 'available' | 'partial'; ignoredCells: number; reconciledCells: number };
  calendarEvents: CampusEvent[];
  gradeTerms: Record<string, Grade[]>;
  scheduleSlots?: { label: string; start: string; end: string }[];
  syncedAt?: string;
  sessionExpiresAt?: string;
  calendar?: {
    status: 'available' | 'unavailable';
    delivery?: 'live' | 'verified-copy';
    sourceUrl?: string;
    checkedAt?: string;
    excludedDates: string[];
  };
  gradesStatus?: 'available' | 'no_records_returned' | 'unavailable';
};
export type ApiErrorCode =
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'UPSTREAM_NOT_CONFIGURED'
  | 'INTERNAL_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_REQUEST'
  | 'RATE_LIMITED'
  | 'SERVICE_BUSY'
  | 'LOGIN_REJECTED'
  | 'CAPTCHA_FAILED'
  | 'UPSTREAM_UNAVAILABLE';
export type ApiResult<T> =
  | { data: T; requestId: string }
  | { error: { code: ApiErrorCode; message: string; diagnosticCode?: string }; requestId: string };
export type ProtocolCheck = {
  status: 'healthy' | 'unhealthy' | 'not_configured';
  code: string;
  checkedAt: string;
  scope: 'public-entry';
};

export type TimetableData = Pick<
  AcademicSnapshot,
  | 'profileId'
  | 'term'
  | 'courses'
  | 'enrolledCourses'
  | 'timetable'
  | 'scheduleSlots'
  | 'calendar'
  | 'calendarEvents'
  | 'syncedAt'
>;

// Public explanatory link for the academic grading convention, not a fetch endpoint.
export const GPA_SOURCE = 'https://academic.ntou.edu.tw/p/405-1005-19661,c3442.php?Lang=zh-tw';

export type SyncSection = 'courses' | 'grades' | 'calendar';
export type AcademicPart = Partial<AcademicSnapshot> & { section: SyncSection };

export type LoginResult = { authenticated: boolean; profileId: string };
export type SessionState = {
  authenticated: boolean;
  profileId?: string;
  sessionExpiresAt?: string;
};
