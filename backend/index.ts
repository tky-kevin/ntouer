import type { ApiErrorCode } from '../packages/contracts/index.ts';
import { demoAdapter } from './adapters/academic.ts';
import { runMonitor, type MonitorEnvironment } from './monitoring/health.ts';

export async function handleRequest(request: Request, env: MonitorEnvironment): Promise<Response> {
  const requestId = crypto.randomUUID();
  const origin = request.headers.get('Origin');
  const allowed = env.ALLOWED_ORIGINS.split(',').map(value => value.trim()).filter(Boolean);
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin', 'X-Request-Id': requestId });
  if (origin && allowed.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  const json = (data: unknown, status = 200) => Response.json({ data, requestId }, { status, headers });
  const error = (code: ApiErrorCode, message: string, status: number) => Response.json({ error: { code, message }, requestId }, { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') { headers.set('Allow', 'GET, OPTIONS'); return error('METHOD_NOT_ALLOWED', '不支援此方法', 405); }
  try {
    switch (new URL(request.url).pathname) {
      case '/api/v1/health': return json({ status: 'ok', service: 'ntouer-api' });
      case '/api/v1/status': {
        const state = await env.MONITOR.get('protocol:v1', 'json');
        const stale = !state || Date.now() - Date.parse(state.check.checkedAt) > 45 * 60 * 1000;
        return json({ protocol: state?.check ?? { status: 'not_configured', scope: 'public-entry' }, stale, authenticatedProtocol: 'not_implemented', notificationsConfigured: Boolean(env.DISCORD_WEBHOOK_URL) });
      }
      case '/api/v1/snapshot':
        if (env.DATA_SOURCE !== 'demo') return error('UPSTREAM_NOT_CONFIGURED', '教務系統串接尚未完成', 503);
        return json(await demoAdapter.snapshot());
      default: return error('NOT_FOUND', '找不到此 API', 404);
    }
  } catch {
    console.error(JSON.stringify({ event: 'api_error', requestId }));
    return error('INTERNAL_ERROR', '服務暫時無法使用', 500);
  }
}
export default {
  fetch: handleRequest,
  async scheduled(_event, env) { await runMonitor(env); },
} satisfies ExportedHandler<ApiEnv>;
