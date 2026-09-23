import { isIP } from 'node:net';
export const NODE_DEFAULT_MAX_IN_FLIGHT = 128;

function origin(value: string, name: string) {
  try {
    const url = new URL(value);
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      url.origin !== value
    )
      throw new Error();
    return value;
  } catch {
    throw new Error(`INVALID_${name}`);
  }
}
export function nodeConfig(env: NodeJS.ProcessEnv) {
  function bounded(name: string, fallback: number, maximum: number) {
    const value = Number(env[name] || fallback);
    if (!Number.isInteger(value) || value < 1 || value > maximum) throw Error(`INVALID_${name}`);
    return value;
  }
  const production = env.NODE_ENV === 'production';
  const port = Number(env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('INVALID_PORT');
  const host = env.HOST || '127.0.0.1';
  if (!isIP(host)) throw new Error('INVALID_HOST');
  const apiOrigin = origin(env.API_ORIGIN || `http://127.0.0.1:${port}`, 'API_ORIGIN');
  const webOrigin = origin(
    env.PUBLIC_WEB_ORIGIN || (production ? apiOrigin : 'http://127.0.0.1:5173'),
    'PUBLIC_WEB_ORIGIN',
  );
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  for (const value of allowed) origin(value, 'ALLOWED_ORIGINS');
  if (production && [apiOrigin, webOrigin, ...allowed].some((v) => !v.startsWith('https://')))
    throw new Error('HTTPS_REQUIRED');
  const source = env.DATA_SOURCE || 'ntou';
  if (!['ntou', 'demo'].includes(source) || (production && source !== 'ntou'))
    throw new Error('INVALID_DATA_SOURCE');
  const secret = env.SESSION_ENCRYPTION_KEY;
  if (
    secret &&
    (!/^[A-Za-z0-9+/]{43}=$/.test(secret) || Buffer.from(secret, 'base64').length !== 32)
  )
    throw new Error('INVALID_SESSION_ENCRYPTION_KEY');
  if (production && !secret) throw new Error('SESSION_ENCRYPTION_KEY_REQUIRED');
  const database = env.NODE_DATABASE_PATH || (production ? 'data/ntouer.sqlite' : ':memory:');
  if (production && database === ':memory:') throw new Error('PERSISTENT_STORAGE_REQUIRED');
  const python = env.OCR_PYTHON;
  if (production && !python) throw new Error('OCR_PYTHON_REQUIRED');
  if (env.ENABLE_SCHEDULER && !['true', 'false'].includes(env.ENABLE_SCHEDULER))
    throw new Error('INVALID_ENABLE_SCHEDULER');
  const scheduler = env.ENABLE_SCHEDULER === 'true';
  if (scheduler) {
    let entry: URL, markers: unknown;
    try {
      entry = new URL(env.NTOU_ENTRY_URL || '');
      markers = JSON.parse(env.NTOU_EXPECTED_MARKERS || '[]');
    } catch {
      throw new Error('INVALID_MONITOR_CONFIGURATION');
    }
    if (
      entry.protocol !== 'https:' ||
      !(entry.hostname === 'ntou.edu.tw' || entry.hostname.endsWith('.ntou.edu.tw')) ||
      entry.username ||
      entry.password ||
      entry.port ||
      !Array.isArray(markers) ||
      !markers.length ||
      !markers.every((v) => typeof v === 'string' && v.length > 0)
    )
      throw new Error('INVALID_MONITOR_CONFIGURATION');
  }
  return {
    production,
    port,
    host,
    apiOrigin,
    database,
    python,
    ocrWorkers: bounded('OCR_WORKERS', 2, 8),
    loginIpLimit: bounded('NODE_LOGIN_IP_LIMIT', 360, 6000),
    maxInFlight: bounded('NODE_MAX_IN_FLIGHT', NODE_DEFAULT_MAX_IN_FLIGHT, 256),
    scheduler,
    runtime: {
      DATA_SOURCE: source,
      PUBLIC_WEB_ORIGIN: webOrigin,
      ALLOWED_ORIGINS: allowed.join(','),
      SESSION_ENCRYPTION_KEY: secret,
      NTOU_ENTRY_URL: env.NTOU_ENTRY_URL || '',
      NTOU_EXPECTED_MARKERS: env.NTOU_EXPECTED_MARKERS || '[]',
      DISCORD_WEBHOOK_URL: env.DISCORD_WEBHOOK_URL || '',
      RELEASE_CHANNEL: 'node',
      RELEASE_SHA: env.RELEASE_SHA,
    },
  };
}
