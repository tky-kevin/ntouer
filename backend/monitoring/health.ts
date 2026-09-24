import type { ProtocolCheck } from '../../packages/contracts/index.ts';
import { sendDiscord } from './discord.ts';

export function isMonitorStale(checkedAt: unknown, now: number): boolean {
  if (typeof checkedAt !== 'string' || !Number.isFinite(now)) return true;
  const timestamp = Date.parse(checkedAt);
  // Producers use toISOString(); reject coercion and normalized invalid calendar dates.
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== checkedAt) return true;
  const age = now - timestamp;
  return age < 0 || age > 45 * 60 * 1000;
}

export async function checkProtocol(
  entryUrl: string,
  markersJson: string,
  transport: typeof fetch = fetch,
): Promise<ProtocolCheck> {
  const result = (status: ProtocolCheck['status'], code: string): ProtocolCheck => ({
    status,
    code,
    checkedAt: new Date().toISOString(),
    scope: 'public-entry',
  });
  let markers: unknown;
  try {
    markers = JSON.parse(markersJson);
  } catch {
    return result('not_configured', 'INVALID_MARKERS');
  }
  if (
    !entryUrl ||
    !Array.isArray(markers) ||
    !markers.length ||
    !markers.every((m) => typeof m === 'string' && m.length > 0)
  )
    return result('not_configured', 'PROTOCOL_NOT_CONFIGURED');
  try {
    const url = new URL(entryUrl);
    if (
      url.protocol !== 'https:' ||
      !(url.hostname === 'ntou.edu.tw' || url.hostname.endsWith('.ntou.edu.tw')) ||
      url.username ||
      url.password ||
      url.port
    )
      return result('not_configured', 'INVALID_UPSTREAM');
    // Deliberately refuse redirects: a changed login/SSO route needs protocol review.
    const response = await transport(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'text/html' },
    });
    if (!response.ok) {
      await response.body?.cancel();
      return result('unhealthy', `HTTP_${response.status}`);
    }
    if (!response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel();
      return result('unhealthy', 'CONTENT_TYPE_CHANGED');
    }
    const reader = response.body?.getReader();
    if (!reader) return result('unhealthy', 'EMPTY_RESPONSE');
    let body = '',
      bytes = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 512 * 1024) {
          await reader.cancel();
          return result('unhealthy', 'RESPONSE_TOO_LARGE');
        }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    return markers.every((marker) => body.includes(marker))
      ? result('healthy', 'OK')
      : result('unhealthy', 'PROTOCOL_MARKERS_CHANGED');
  } catch {
    return result('unhealthy', 'NETWORK_OR_TIMEOUT');
  }
}

export type MonitorRun = {
  trigger: 'cloudflare-cron' | 'node-timer' | 'manual';
  scheduledAt?: string;
  cron?: string;
  release?: string;
};
export type MonitorState = {
  run?: MonitorRun & { id: string; completedAt: string };
  lastNotification?: { kind: 'incident' | 'recovery'; messageId: string; sentAt: string };
  history?: {
    runId: string;
    at: string;
    status: string;
    failures: number;
    alert: string | null;
    messageId?: string;
  }[];
  check: ProtocolCheck;
  failures: number;
  incident: boolean;
  notifiedAt: string | null;
  delivery: 'pending' | 'sent' | 'not_configured';
};
// Narrow the storage port to the operations used here; the runtime KV binding satisfies it.
export type MonitorEnvironment = {
  transport: typeof fetch;
  NTOU_ENTRY_URL: string;
  NTOU_EXPECTED_MARKERS: string;
  DISCORD_WEBHOOK_URL: string;
  RELEASE_CHANNEL?: string;
  DRILL_ID?: string;
} & {
  MONITOR: {
    get(key: string, type: 'json'): Promise<MonitorState | null>;
    put(key: string, value: string): Promise<void>;
  };
};
export type MonitorResult =
  { persisted: true } | { persisted: false; operation: 'get' | 'put'; errorType: string };

function storageError(operation: 'get' | 'put', error: unknown): MonitorResult {
  const errorType = error instanceof Error ? error.name : 'unknown';
  console.error(JSON.stringify({ event: 'monitor_storage_failed', operation, errorType }));
  return { persisted: false, operation, errorType };
}

export function transition(previous: MonitorState | null, check: ProtocolCheck) {
  const failures = check.status === 'unhealthy' ? (previous?.failures ?? 0) + 1 : 0;
  const incident =
    check.status === 'healthy' ? false : failures >= 2 || (previous?.incident ?? false);
  const dueReminder =
    !previous?.notifiedAt ||
    Date.parse(check.checkedAt) - Date.parse(previous.notifiedAt) >= 6 * 60 * 60 * 1000;
  const alert: 'incident' | 'recovery' | null =
    check.status === 'not_configured'
      ? null
      : incident && (!previous?.incident || previous.delivery !== 'sent' || dueReminder)
        ? 'incident'
        : !incident && previous?.incident
          ? 'recovery'
          : null;
  return {
    state: {
      check,
      failures,
      incident,
      notifiedAt: previous?.notifiedAt ?? null,
      delivery: previous?.delivery ?? 'pending',
    } as MonitorState,
    alert,
  };
}

export async function runMonitor(
  env: MonitorEnvironment,
  run: MonitorRun = { trigger: 'manual' },
): Promise<MonitorResult> {
  const runId = crypto.randomUUID();
  let previous: MonitorState | null;
  try {
    previous = await env.MONITOR.get('protocol:v1', 'json');
  } catch (error) {
    return storageError('get', error);
  }
  const check = await checkProtocol(env.NTOU_ENTRY_URL, env.NTOU_EXPECTED_MARKERS, env.transport);
  const { state, alert } = transition(previous, check);
  let messageId: string | undefined;
  state.lastNotification = previous?.lastNotification;
  // Recovery remains pending until delivered; a failed webhook is retried next cron.
  const pendingRecovery = previous?.incident && check.status === 'healthy';
  if (alert) {
    if (!env.DISCORD_WEBHOOK_URL) {
      state.delivery = 'not_configured';
      if (pendingRecovery) state.incident = true;
    } else {
      try {
        messageId = await sendDiscord(
          env.DISCORD_WEBHOOK_URL,
          `NTOUer [${env.RELEASE_CHANNEL || 'local'}]${env.DRILL_ID ? ` [監測演練 ${env.DRILL_ID}]` : ''} 教務入口${alert === 'incident' ? '異常' : '恢復'}：${check.code}（${check.checkedAt}）。檢查範圍：公開入口，非登入後課表／成績。`,
          env.transport,
        );
        state.delivery = 'sent';
        state.notifiedAt = check.checkedAt;
        state.lastNotification = { kind: alert, messageId, sentAt: check.checkedAt };
      } catch (error) {
        state.delivery = 'pending';
        if (pendingRecovery) state.incident = true;
        const code =
          error instanceof Error &&
          /^(INVALID_WEBHOOK|WEBHOOK_RECEIPT_INVALID|WEBHOOK_TRANSPORT_INVOCATION|WEBHOOK_TRANSPORT_FAILED|WEBHOOK_HTTP_\d{3}|RESPONSE_TOO_LARGE)$/.test(
            error.message,
          )
            ? error.message
            : error instanceof Error
              ? error.name
              : 'unknown';
        console.error(JSON.stringify({ event: 'monitor_notification_failed', code }));
      }
    }
  }
  state.run = { ...run, id: runId, completedAt: new Date().toISOString() };
  state.history = [
    ...(previous?.history || []),
    {
      runId,
      at: check.checkedAt,
      status: check.status,
      failures: state.failures,
      alert,
      ...(messageId ? { messageId } : {}),
    },
  ].slice(-12);
  try {
    await env.MONITOR.put('protocol:v1', JSON.stringify(state));
  } catch (error) {
    return storageError('put', error);
  }
  console.log(JSON.stringify({ event: 'protocol_check', ...state }));
  return { persisted: true };
}
