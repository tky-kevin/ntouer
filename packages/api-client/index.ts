import type { AcademicSnapshot, ApiResult } from '../contracts/index.ts';

// No React, browser storage, school protocol or Cloudflare dependencies here.
export function createApiClient(baseUrl = '', transport: typeof fetch = fetch) {
  return {
    async getSnapshot(signal?: AbortSignal): Promise<AcademicSnapshot> {
      const response = await transport(`${baseUrl.replace(/\/$/, '')}/api/v1/snapshot`, {
        headers: { Accept: 'application/json' }, cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
      });
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('API_RESPONSE_INVALID');
      const result: ApiResult<AcademicSnapshot> = await response.json();
      if (!response.ok || 'error' in result) throw new Error('error' in result ? result.error.code : 'API_UNAVAILABLE');
      if (!result.data || !Array.isArray(result.data.courses) || !Array.isArray(result.data.calendarEvents) || !result.data.term || !result.data.gradeTerms) throw new Error('API_RESPONSE_INVALID');
      return result.data;
    },
  };
}
