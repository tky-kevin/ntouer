import type { ProtocolCheck } from '../../packages/contracts/index.ts';

export async function checkProtocol(entryUrl: string, markersJson: string, transport: typeof fetch = fetch): Promise<ProtocolCheck> {
  const result = (status: ProtocolCheck['status'], code: string): ProtocolCheck => ({ status, code, checkedAt: new Date().toISOString(), scope: 'public-entry' });
  let markers: unknown;
  try { markers = JSON.parse(markersJson); } catch { return result('not_configured', 'INVALID_MARKERS'); }
  if (!entryUrl || !Array.isArray(markers) || !markers.length || !markers.every(m => typeof m === 'string' && m.length > 0)) return result('not_configured', 'PROTOCOL_NOT_CONFIGURED');
  try {
    const url = new URL(entryUrl);
    if (url.protocol !== 'https:' || !(url.hostname === 'ntou.edu.tw' || url.hostname.endsWith('.ntou.edu.tw')) || url.username || url.password || url.port) return result('not_configured', 'INVALID_UPSTREAM');
    // Deliberately refuse redirects: a changed login/SSO route needs protocol review.
    const response = await transport(url, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { Accept: 'text/html' } });
    if (!response.ok) { await response.body?.cancel(); return result('unhealthy', `HTTP_${response.status}`); }
    if (!response.headers.get('content-type')?.includes('text/html')) { await response.body?.cancel(); return result('unhealthy', 'CONTENT_TYPE_CHANGED'); }
    const reader = response.body?.getReader();
    if (!reader) return result('unhealthy', 'EMPTY_RESPONSE');
    let body = '', bytes = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 512 * 1024) { await reader.cancel(); return result('unhealthy', 'RESPONSE_TOO_LARGE'); }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } finally { reader.releaseLock(); }
    return markers.every(marker => body.includes(marker)) ? result('healthy', 'OK') : result('unhealthy', 'PROTOCOL_MARKERS_CHANGED');
  } catch { return result('unhealthy', 'NETWORK_OR_TIMEOUT'); }
}

export type MonitorState = { check: ProtocolCheck; failures: number; incident: boolean; notifiedAt: string | null; delivery: 'pending' | 'sent' | 'not_configured' };
// Narrow the storage port to the operations used here; the runtime KV binding satisfies it.
export type MonitorEnvironment = Omit<ApiEnv, 'MONITOR'> & {
  MONITOR: { get(key: string, type: 'json'): Promise<MonitorState | null>; put(key: string, value: string): Promise<void> };
};
export function transition(previous: MonitorState | null, check: ProtocolCheck) {
  const failures = check.status === 'unhealthy' ? (previous?.failures ?? 0) + 1 : 0;
  const incident = check.status === 'healthy' ? false : failures >= 2 || (previous?.incident ?? false);
  const dueReminder = !previous?.notifiedAt || Date.parse(check.checkedAt) - Date.parse(previous.notifiedAt) >= 6 * 60 * 60 * 1000;
  const alert = check.status === 'not_configured' ? null
    : incident && (!previous?.incident || previous.delivery !== 'sent' || dueReminder) ? 'incident'
    : !incident && previous?.incident ? 'recovery' : null;
  return { state: { check, failures, incident, notifiedAt: previous?.notifiedAt ?? null, delivery: previous?.delivery ?? 'pending' } satisfies MonitorState, alert };
}

export async function runMonitor(env: MonitorEnvironment) {
  const previous = await env.MONITOR.get('protocol:v1', 'json');
  const check = await checkProtocol(env.NTOU_ENTRY_URL, env.NTOU_EXPECTED_MARKERS);
  const { state, alert } = transition(previous, check);
  // Recovery remains pending until delivered; a failed webhook is retried next cron.
  const pendingRecovery = previous?.incident && check.status === 'healthy';
  if (alert) {
    if (!env.DISCORD_WEBHOOK_URL) {
      state.delivery = 'not_configured';
      if (pendingRecovery) state.incident = true;
    } else {
      try {
        const url = new URL(env.DISCORD_WEBHOOK_URL);
        if (url.protocol !== 'https:' || url.hostname !== 'discord.com' || !url.pathname.startsWith('/api/webhooks/')) throw new Error('INVALID_WEBHOOK');
        url.searchParams.set('wait', 'true');
        const response = await fetch(url, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: `NTOUer 教務入口${alert === 'incident' ? '異常' : '恢復'}：${check.code}（${check.checkedAt}）。檢查範圍：公開入口，非登入後課表／成績。`, allowed_mentions: { parse: [] } }),
        });
        await response.body?.cancel();
        if (!response.ok) throw new Error('WEBHOOK_FAILED');
        state.delivery = 'sent'; state.notifiedAt = check.checkedAt;
      } catch {
        state.delivery = 'pending';
        if (pendingRecovery) state.incident = true;
        console.error(JSON.stringify({ event: 'monitor_notification_failed' }));
      }
    }
  }
  await env.MONITOR.put('protocol:v1', JSON.stringify(state));
  console.log(JSON.stringify({ event: 'protocol_check', ...state }));
}
