import type { AcademicSnapshot, TimetableData, ApiResult, AcademicPart } from '../contracts/index.ts';
export class ApiClientError extends Error {
  readonly code: string;
  readonly requestId?: string;
  constructor(code: string, message: string, requestId?: string) { super(message); this.code = code; this.requestId = requestId; }
}

// No React, browser storage, school protocol or Cloudflare dependencies here.
export function createApiClient(baseUrl = '', transport: typeof fetch = fetch) {
  async function request<T>(path: string, init: RequestInit = {}, timeout = 120000): Promise<T> {
    const options = {
      ...init, credentials: 'include' as const, headers: { Accept: 'application/json', ...init.headers }, cache: 'no-store' as const,
      signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
    };
    const response = await transport(`${baseUrl.replace(/\/$/, '')}${path}`, options);
    if (!response.headers.get('content-type')?.includes('application/json')) throw new ApiClientError('API_RESPONSE_INVALID', '服務回應格式異常');
    const result: ApiResult<T> = await response.json();
    if (!response.ok || 'error' in result) throw new ApiClientError('error' in result ? result.error.code : 'API_UNAVAILABLE', 'error' in result ? result.error.message : '服務暫時無法使用', result.requestId);
    return result.data;
  }
  return {
    session:()=>request<{authenticated:boolean;profileId?:string;sessionExpiresAt?:string}>('/api/v1/auth/session'),
    getPart:(section:'courses'|'grades',signal?:AbortSignal)=>request<AcademicPart>('/api/v1/sync?section='+section,{signal}),
    getCalendar:(term:string,signal?:AbortSignal)=>request<AcademicPart>('/api/v1/calendar?term='+encodeURIComponent(term),{signal}),
    async getSnapshot(signal?: AbortSignal, demo = false): Promise<AcademicSnapshot> {
      const data = await request<AcademicSnapshot>(demo ? '/api/v1/demo' : '/api/v1/snapshot', { signal });
      if (!data || !Array.isArray(data.courses) || !Array.isArray(data.calendarEvents) || !data.term || !data.gradeTerms) throw new ApiClientError('API_RESPONSE_INVALID', '資料格式異常');
      return data;
    },
    async getTimetable(term:string,signal?:AbortSignal){const data=await request<TimetableData>(`/api/v1/timetable?term=${encodeURIComponent(term)}`,{signal});if(!data||data.term?.id!==term||!Array.isArray(data.courses)||!Array.isArray(data.calendarEvents))throw new ApiClientError('API_RESPONSE_INVALID','課表學期或資料格式異常');return data;},
    login: (username: string, password: string) => request<{ authenticated: boolean }>('/api/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) }),
    logout: () => request('/api/v1/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  };
}
