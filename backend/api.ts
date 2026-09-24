import { loadCalendar } from './adapters/calendar.ts';
import type { ApiErrorCode } from '../packages/contracts/index.ts';
import { demoAdapter } from './adapters/academic.ts';
import { AisSession, ProtocolError, readLimited } from './adapters/ntou/http.ts';
import { login } from './adapters/ntou/login.ts';
import { academicSnapshot, academicTimetable, academicPart } from './adapters/ntou/academic.ts';
import {
  createSession,
  deleteSession,
  expiredCookie,
  getSession,
  hash,
  readToken,
  seal,
} from './auth/session.ts';
import type { Runtime } from './runtime/ports.ts';
import { isMonitorStale, type MonitorState } from './monitoring/health.ts';

export async function handleRequest(
  request: Request,
  env: Runtime,
  context: { clientIp: string } = { clientIp: 'unknown' },
): Promise<Response> {
  const requestId = crypto.randomUUID(),
    url = new URL(request.url),
    origin = request.headers.get('Origin');
  const allowed = env.ALLOWED_ORIGINS.split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
    'X-Request-Id': requestId,
  });
  if (origin && allowed.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
  }
  const json = (data: unknown, status = 200) =>
    Response.json({ data, requestId }, { status, headers });
  const error = (code: ApiErrorCode, message: string, status: number, diagnosticCode?: string) =>
    Response.json(
      { error: { code, message, ...(diagnosticCode ? { diagnosticCode } : {}) }, requestId },
      { status, headers },
    );
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const authRoute = ['/api/v1/auth/login', '/api/v1/auth/logout'].includes(url.pathname);
  if (request.method !== (authRoute ? 'POST' : 'GET')) {
    headers.set('Allow', authRoute ? 'POST, OPTIONS' : 'GET, OPTIONS');
    return error('METHOD_NOT_ALLOWED', '不支援此方法', 405);
  }
  // JSON-only plus exact Origin check prevent browser login/logout CSRF.
  if (
    authRoute &&
    ((origin &&
      origin !== url.origin &&
      origin !== env.PUBLIC_WEB_ORIGIN &&
      !allowed.includes(origin)) ||
      !request.headers.get('Content-Type')?.startsWith('application/json'))
  )
    return error('FORBIDDEN', '請求來源不符', 403);
  try {
    switch (url.pathname) {
      case '/api/v1/health':
        return json({
          status: 'ok',
          service: 'ntouer-api',
          channel: env.RELEASE_CHANNEL || 'local',
          release: env.RELEASE_SHA || 'local',
        });
      case '/api/v1/status': {
        let state: MonitorState | null;
        try {
          state = await env.MONITOR.get('protocol:v1', 'json');
        } catch (failure) {
          console.error(
            JSON.stringify({
              event: 'monitor_storage_failed',
              operation: 'get',
              errorType: failure instanceof Error ? failure.name : 'unknown',
              requestId,
            }),
          );
          return error('UPSTREAM_UNAVAILABLE', '監測狀態暫時無法取得', 503);
        }
        const stale = isMonitorStale(state?.check?.checkedAt, Date.now());
        return json({
          channel: env.RELEASE_CHANNEL || 'local',
          lastRun: state?.run ?? null,
          consecutiveFailures: state?.failures ?? 0,
          incident: state?.incident ?? false,
          notification: {
            delivery: state?.delivery ?? 'not_configured',
            lastSentAt: state?.notifiedAt ?? null,
            kind: state?.lastNotification?.kind ?? null,
          },
          coverage: { publicEntry: true, login: false, timetable: false, grades: false },
          protocol: state?.check ?? { status: 'not_configured', scope: 'public-entry' },
          stale,
          authenticatedProtocol: 'on_demand',
          notificationsConfigured: Boolean(env.DISCORD_WEBHOOK_URL),
        });
      }
      case '/api/v1/calendar': {
        const term = url.searchParams.get('term');
        if (!term || !/^\d{3}-[1-4]$/.test(term))
          return error('INVALID_REQUEST', '請選擇有效學期', 400);
        const calendar = await loadCalendar(term, env.transport);
        if (!calendar) return error('UPSTREAM_UNAVAILABLE', '目前無法取得這個學期的校曆', 503);
        return json({
          section: 'calendar',
          calendarEvents: calendar.events,
          calendar: {
            status: 'available',
            delivery: calendar.delivery,
            sourceUrl: calendar.sourceUrl,
            checkedAt: calendar.checkedAt,
            excludedDates: calendar.excludedDates,
          },
          term: { id: term, start: calendar.start, end: calendar.end },
        });
      }
      case '/api/v1/auth/session': {
        const token = readToken(request);
        const stored =
          token && env.sessions && env.SESSION_ENCRYPTION_KEY
            ? await getSession(env.sessions, env.SESSION_ENCRYPTION_KEY, token)
            : null;
        return json({
          authenticated: !!stored,
          profileId: stored ? await hash(stored.username.toUpperCase()) : undefined,
          sessionExpiresAt: stored ? new Date(stored.expiresAt * 1000).toISOString() : undefined,
        });
      }
      case '/api/v1/demo':
        return json(await demoAdapter.snapshot());
      case '/api/v1/auth/login': {
        if (!env.sessions || !env.solveCaptcha || !env.SESSION_ENCRYPTION_KEY || !env.LOGIN_LIMITER)
          return error('UPSTREAM_NOT_CONFIGURED', '登入服務尚未設定', 503);
        if (!(await env.LOGIN_LIMITER.limit({ key: `ip:${context.clientIp}` })).success) {
          headers.set('Retry-After', '60');
          return error(
            'RATE_LIMITED',
            '登入次數較多，請等候一分鐘後再試。',
            429,
            'LOGIN_IP_RATE_LIMIT',
          );
        }
        let body: { username?: unknown; password?: unknown };
        try {
          body = JSON.parse(
            new TextDecoder().decode(await readLimited(new Response(request.body), 4096)),
          );
        } catch {
          return error('INVALID_REQUEST', '請輸入有效帳密', 400);
        }
        if (
          !body ||
          typeof body.username !== 'string' ||
          typeof body.password !== 'string' ||
          !/^[a-z0-9]{4,32}$/i.test(body.username) ||
          !body.password ||
          body.password.length > 256
        )
          return error('INVALID_REQUEST', '請輸入有效帳密', 400);
        const username = body.username.toUpperCase();
        if (!(await env.LOGIN_LIMITER.limit({ key: `account:${await hash(username)}` })).success) {
          headers.set('Retry-After', '60');
          return error(
            'RATE_LIMITED',
            '登入次數較多，請等候一分鐘後再試。',
            429,
            'LOGIN_ACCOUNT_RATE_LIMIT',
          );
        }
        const ais = new AisSession(env.transport);
        await login(ais, username, body.password, env.solveCaptcha);
        body.password = ''; // Never persist credentials.
        const previous = readToken(request);
        if (previous) await deleteSession(env.sessions, previous);
        const created = await createSession(env.sessions, env.SESSION_ENCRYPTION_KEY, {
          username,
          cookies: await ais.jar.serialize(),
        });
        headers.set('Set-Cookie', created.cookie);
        return json({ authenticated: true, profileId: await hash(username), expiresIn: 1800 });
      }
      case '/api/v1/auth/logout': {
        const token = readToken(request);
        if (token && env.sessions) await deleteSession(env.sessions, token);
        headers.set('Set-Cookie', expiredCookie);
        return json({ authenticated: false });
      }
      case '/api/v1/sync':
      case '/api/v1/timetable':
      case '/api/v1/snapshot': {
        const section = url.searchParams.get('section');
        if (url.pathname.endsWith('/sync') && !['courses', 'grades'].includes(section || ''))
          return error('INVALID_REQUEST', '同步項目不符', 400);
        const term = url.searchParams.get('term');
        if (url.pathname.endsWith('/timetable') && (!term || !/^\d{3}-[1-4]$/.test(term)))
          return error('INVALID_REQUEST', '請選擇有效學期', 400);
        const token = readToken(request);
        if (!token && env.DATA_SOURCE === 'demo' && url.pathname === '/api/v1/snapshot')
          return json(await demoAdapter.snapshot());
        if (!token) return error('UNAUTHORIZED', '請先登入教務系統', 401);
        if (!env.sessions || !env.SESSION_ENCRYPTION_KEY)
          return error('UPSTREAM_NOT_CONFIGURED', '登入服務尚未設定', 503);
        const stored = await getSession(env.sessions, env.SESSION_ENCRYPTION_KEY, token);
        if (!stored) {
          return error('UNAUTHORIZED', '登入已過期，請重新登入', 401);
        }
        const tokenHash = await hash(token),
          now = Math.floor(Date.now() / 1000);
        const lockUntil = now + 120;
        const lock = await env.sessions.acquire(tokenHash, now, lockUntil);
        if (!lock) {
          headers.set('Retry-After', '5');
          return error(
            'RATE_LIMITED',
            '這個帳號有資料正在同步，請等候同步結束後再試。',
            429,
            'SYNC_ALREADY_RUNNING',
          );
        }
        try {
          // Re-read under the lease: another sync may have committed fresh cookies.
          const active = await getSession(env.sessions, env.SESSION_ENCRYPTION_KEY, token);
          if (!active) return error('UNAUTHORIZED', '登入已過期，請重新登入', 401);
          const ais = new AisSession(env.transport, active.cookies);
          const snapshot = url.pathname.endsWith('/sync')
            ? {
                ...(await academicPart(
                  ais,
                  active.username,
                  section as 'courses' | 'grades',
                  requestId,
                )),
                section,
              }
            : url.pathname.endsWith('/timetable')
              ? await academicTimetable(ais, term!, requestId, true, env.transport)
              : await academicSnapshot(ais, active.username, requestId, env.transport);
          const profileId = await hash(active.username.toUpperCase());
          const payload = await seal(
            { username: active.username, cookies: await ais.jar.serialize() },
            env.SESSION_ENCRYPTION_KEY,
          );
          // No separate read/check: revocation, hard expiry and lease ownership are
          // checked by the storage write that authorizes this response.
          if (
            !(await env.sessions.update(
              tokenHash,
              payload,
              Math.floor(Date.now() / 1000),
              lockUntil,
            ))
          )
            return error('UNAUTHORIZED', '登入或同步已過期，請重新確認登入狀態', 401);
          return json({
            ...snapshot,
            profileId,
            ...(url.pathname.endsWith('/timetable')
              ? {}
              : { sessionExpiresAt: new Date(active.expiresAt * 1000).toISOString() }),
          });
        } catch (failure) {
          if (failure instanceof ProtocolError && failure.code === 'SESSION_EXPIRED') {
            await deleteSession(env.sessions, token);
            // A late GET must not clear a newer login cookie set by another tab.
            return error('UNAUTHORIZED', '教務登入已過期，請重新登入', 401);
          }
          throw failure;
        } finally {
          await env.sessions.release(tokenHash, lockUntil);
        }
      }
      default:
        return error('NOT_FOUND', '找不到此 API', 404);
    }
  } catch (failure) {
    const code = failure instanceof ProtocolError ? failure.code : 'INTERNAL_ERROR';
    if (code === 'TIMETABLE_TERM_INVALID')
      return error('INVALID_REQUEST', '教務系統不提供此學期', 400);
    console.error(JSON.stringify({ event: 'api_error', requestId, route: url.pathname, code }));
    if (code === 'LOGIN_REJECTED')
      return error('LOGIN_REJECTED', '登入未成功，請確認帳密後重試', 401);
    if (code === 'SERVICE_BUSY') {
      headers.set('Retry-After', '5');
      return error('SERVICE_BUSY', '服務忙碌中，請稍後重試。', 503, code);
    }
    if (code === 'CAPTCHA_IMAGE_UNAVAILABLE')
      return error(
        'UPSTREAM_UNAVAILABLE',
        '教務系統的驗證碼圖片暫時無法取得，請稍後重新登入。',
        503,
        code,
      );
    if (code === 'CAPTCHA_FAILED')
      return error('CAPTCHA_FAILED', '驗證碼辨識未成功，請重試', 503, code);
    if (/^UPSTREAM_HTTP_\d{3}$/.test(code))
      return error('UPSTREAM_UNAVAILABLE', '教務系統暫時無法回應，請稍候再試。', 503, code);
    if (['UPSTREAM_NETWORK_ERROR', 'UPSTREAM_TIMEOUT'].includes(code))
      return error('UPSTREAM_UNAVAILABLE', '連線至教務系統失敗或逾時，請稍後重試。', 503, code);
    return error('UPSTREAM_UNAVAILABLE', '教務服務暫時無法完成請求，請稍後重試', 502, code);
  }
}
