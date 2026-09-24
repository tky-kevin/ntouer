import type {
  AcademicSnapshot,
  TimetableData,
  ApiResult,
  AcademicPart,
  LoginResult,
  SessionState,
} from '../contracts/index.ts';
import {
  isPart,
  isSnapshot,
  isTimetable,
  selectPart,
  isLoginResult,
  isSessionState,
} from '../contracts/validation.ts';
export class ApiClientError extends Error {
  readonly code: string;
  readonly requestId?: string;
  readonly status?: number;
  readonly diagnosticCode?: string;
  constructor(
    code: string,
    message: string,
    requestId?: string,
    status?: number,
    diagnosticCode?: string,
  ) {
    super(message);
    this.code = code;
    this.requestId = requestId;
    this.status = status;
    this.diagnosticCode = diagnosticCode;
  }
}

// No React, browser storage, school protocol or Cloudflare dependencies here.
export function createApiClient(baseUrl = '', transport: typeof fetch = fetch) {
  let schoolTail: Promise<void> = Promise.resolve();
  async function request<T>(
    path: string,
    init: RequestInit = {},
    timeout = 120000,
    validate?: (data: unknown) => boolean,
  ): Promise<T> {
    const options = {
      ...init,
      credentials: 'include' as const,
      headers: { Accept: 'application/json', ...init.headers },
      cache: 'no-store' as const,
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(timeout)])
        : AbortSignal.timeout(timeout),
    };
    let response: Response;
    try {
      response = await transport(`${baseUrl.replace(/\/$/, '')}${path}`, options);
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw new ApiClientError(
        options.signal.aborted ? 'REQUEST_TIMEOUT' : 'NETWORK_UNAVAILABLE',
        options.signal.aborted ? '等待回應逾時，請稍後再試。' : '無法連線，請確認網路後再試。',
      );
    }
    const headerId =
      response.headers.get('X-Request-Id') || response.headers.get('CF-Ray') || undefined;
    const safeId = (id: unknown) =>
      typeof id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(id) ? id : undefined;
    const fail = () =>
      new ApiClientError(
        response.ok ? 'API_RESPONSE_INVALID' : 'API_UNAVAILABLE',
        response.ok ? '收到的資料無法讀取，請更新資料後再試。' : '服務暫時無法使用，請稍後再試。',
        safeId(headerId),
        response.status,
      );
    if (!response.headers.get('content-type')?.includes('application/json')) throw fail();
    let result: ApiResult<T>;
    try {
      result = await response.json();
    } catch {
      throw fail();
    }
    if (!result || typeof result !== 'object') throw fail();
    if (!response.ok || 'error' in result) {
      if (
        !('error' in result) ||
        !result.error ||
        typeof result.error.code !== 'string' ||
        typeof result.error.message !== 'string'
      )
        throw fail();
      throw new ApiClientError(
        result.error.code,
        result.error.message,
        safeId(result.requestId) || safeId(headerId),
        response.status,
        result.error.diagnosticCode,
      );
    }
    if (!('data' in result)) throw fail();
    if (validate && !validate(result.data))
      throw new ApiClientError(
        'API_RESPONSE_INVALID',
        '收到的資料格式異常，已保留原有資料。',
        safeId(result.requestId) || safeId(headerId),
        response.status,
      );
    return result.data;
  }
  function schoolRequest<T>(
    path: string,
    signal?: AbortSignal,
    validate?: (data: unknown) => boolean,
  ): Promise<T> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const task = schoolTail.then(() => {
      // A cancelled queued view needs no request. Once sent, however, retain the
      // connection until completion: aborting fetch does not release a server lock.
      if (signal?.aborted) return undefined as T;
      return request<T>(path, {}, 120000, validate);
    });
    const barrier = task.then(() => undefined);
    schoolTail = barrier;
    const reset = () => {
      if (schoolTail === barrier) schoolTail = Promise.resolve();
    };
    // A failed request stops requests already queued behind it; a later explicit
    // action may try again. Never automatically retry a server lock or rate limit.
    void barrier.then(reset, reset);
    if (!signal) return task;
    return new Promise<T>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      const clean = () => signal.removeEventListener('abort', abort);
      void task.then(
        (value) => {
          clean();
          resolve(value);
        },
        (error) => {
          clean();
          reject(error);
        },
      );
      if (signal.aborted) abort();
    });
  }
  return {
    session: () => request<SessionState>('/api/v1/auth/session', {}, 120000, isSessionState),
    getPart: (section: 'courses' | 'grades', signal?: AbortSignal) =>
      schoolRequest<AcademicPart>('/api/v1/sync?section=' + section, signal, (v) =>
        isPart(v, section),
      ).then(selectPart),
    getCalendar: (term: string, signal?: AbortSignal) =>
      request<AcademicPart>(
        '/api/v1/calendar?term=' + encodeURIComponent(term),
        { signal },
        120000,
        (v) => isPart(v, 'calendar') && v.term?.id === term,
      ).then(selectPart),
    async getSnapshot(signal?: AbortSignal, demo = false): Promise<AcademicSnapshot> {
      const data = await (demo
        ? request<AcademicSnapshot>('/api/v1/demo', { signal }, 120000, isSnapshot)
        : schoolRequest<AcademicSnapshot>('/api/v1/snapshot', signal, isSnapshot));
      return data;
    },
    async getTimetable(term: string, signal?: AbortSignal) {
      const data = await schoolRequest<TimetableData>(
        `/api/v1/timetable?term=${encodeURIComponent(term)}`,
        signal,
        (v) => isTimetable(v) && v.term.id === term,
      );
      return data;
    },
    login: (username: string, password: string) =>
      request<LoginResult>(
        '/api/v1/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        },
        120000,
        isLoginResult,
      ),
    logout: () =>
      request(
        '/api/v1/auth/logout',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
        10000,
      ),
  };
}
