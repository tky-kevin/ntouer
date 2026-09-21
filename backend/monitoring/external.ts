import { readLimited } from '../http/read-limited.ts';
import { isMonitorStale } from './health.ts';

// Only public, deployed origins belong here. New app/api origins await release.
export const externalTargets = [
  { id: 'staging-web', origin: 'https://staging.ntouer.workers.dev', channel: 'staging' },
  { id: 'staging-api', origin: 'https://api-staging.ntouer.workers.dev', channel: 'staging' },
  { id: 'legacy-web', origin: 'https://ntouer-web.ntouer.workers.dev', channel: null },
  { id: 'legacy-api', origin: 'https://ntouer-api.ntouer.workers.dev', channel: null },
] as const;

type Target = (typeof externalTargets)[number];
type FailureCode =
  'UNREACHABLE' | 'HTTP_ERROR' | 'INVALID_RESPONSE' | 'UNHEALTHY' | 'STALE' | 'CRON_MISSING';
export type ProbeResult = { target: Target['id']; code: FailureCode | 'OK' };
export type ExternalReport = { checkedAt: string; results: ProbeResult[] };
export type AlertState = {
  version: 1;
  lastNotification: { kind: 'incident' | 'recovery'; at: string } | null;
};

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

async function probeEndpoint(
  target: Target,
  endpoint: 'health' | 'status',
  now: () => number,
  transport: typeof fetch,
): Promise<ProbeResult['code']> {
  let response: Response;
  try {
    response = await transport(`${target.origin}/api/v1/${endpoint}`, {
      redirect: 'manual',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return 'UNREACHABLE';
  }
  try {
    if (response.status !== 200) {
      await response.body?.cancel();
      return 'HTTP_ERROR';
    }
    if (response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      await response.body?.cancel();
      return 'INVALID_RESPONSE';
    }
    const envelope: unknown = JSON.parse(
      new TextDecoder().decode(await readLimited(response, 32768)),
    );
    if (
      !object(envelope) ||
      typeof envelope.requestId !== 'string' ||
      !envelope.requestId ||
      !object(envelope.data)
    )
      return 'INVALID_RESPONSE';
    const body = envelope.data;
    if (target.channel && body.channel !== target.channel) return 'INVALID_RESPONSE';
    if (endpoint === 'health') {
      return body.status === 'ok' && body.service === 'ntouer-api' ? 'OK' : 'UNHEALTHY';
    }
    if (!object(body.protocol)) return 'INVALID_RESPONSE';
    // Independently reject stale/future/normalized dates even if an old API says false.
    if (body.stale !== false || isMonitorStale(body.protocol.checkedAt, now())) return 'STALE';
    if (body.protocol.status !== 'healthy' || body.protocol.scope !== 'public-entry')
      return 'UNHEALTHY';
    if (
      target.channel &&
      (!object(body.lastRun) ||
        body.lastRun.trigger !== 'cloudflare-cron' ||
        isMonitorStale(body.lastRun.completedAt, now()))
    )
      return 'CRON_MISSING';
    return 'OK';
  } catch {
    return 'INVALID_RESPONSE';
  }
}

export async function probeExternal(
  transport: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<ExternalReport> {
  const results = await Promise.all(
    externalTargets.map(async (target): Promise<ProbeResult> => {
      for (const endpoint of ['health', 'status'] as const) {
        let code = await probeEndpoint(target, endpoint, now, transport);
        if (code !== 'OK') code = await probeEndpoint(target, endpoint, now, transport);
        if (code !== 'OK') return { target: target.id, code };
      }
      return { target: target.id, code: 'OK' };
    }),
  );
  return { checkedAt: new Date(now()).toISOString(), results };
}

export function parseAlertState(value: unknown, now: number): AlertState {
  if (!object(value) || value.version !== 1) throw new Error('INVALID_ALERT_STATE');
  if (value.lastNotification === null) return { version: 1, lastNotification: null };
  const entry = value.lastNotification;
  if (
    !object(entry) ||
    (entry.kind !== 'incident' && entry.kind !== 'recovery') ||
    typeof entry.at !== 'string' ||
    !Number.isFinite(Date.parse(entry.at)) ||
    new Date(entry.at).toISOString() !== entry.at ||
    Date.parse(entry.at) > now
  ) {
    throw new Error('INVALID_ALERT_STATE');
  }
  return { version: 1, lastNotification: { kind: entry.kind, at: entry.at } };
}

// Caller owns persistence. Advance delivery state only after a validated receipt.
export async function notifyExternal(
  report: ExternalReport,
  state: AlertState,
  notify: (message: string) => Promise<string>,
  drill = false,
): Promise<{ state: AlertState; delivery: 'none' | 'sent' | 'failed' }> {
  const unhealthy = report.results.some((result) => result.code !== 'OK');
  const previous = state.lastNotification;
  const kind = unhealthy ? 'incident' : 'recovery';
  const due = unhealthy
    ? previous?.kind !== 'incident' ||
      Date.parse(report.checkedAt) - Date.parse(previous.at) >= 6 * 60 * 60 * 1000
    : previous?.kind === 'incident';
  if (!due) return { state, delivery: 'none' };
  const prefix = drill ? '[NTOUer 外部監測演練／synthetic]' : '[NTOUer 外部監測]';
  const message = `${prefix} ${kind}\n${report.checkedAt}\n${report.results.map((result) => `${result.target}: ${result.code}`).join('\n')}`;
  try {
    const receipt = await notify(message);
    if (!/^\d+$/.test(receipt)) throw new Error('INVALID_RECEIPT');
  } catch {
    return { state, delivery: 'failed' };
  }
  return {
    state: { version: 1, lastNotification: { kind, at: report.checkedAt } },
    delivery: 'sent',
  };
}
