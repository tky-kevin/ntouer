import { CookieJar, type SerializedCookieJar } from 'tough-cookie';

export const AIS_ORIGIN = 'https://ais.ntou.edu.tw';
export class ProtocolError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
export function aisUrl(path: string, base = AIS_ORIGIN + '/'): URL {
  const url = new URL(path, base);
  if (url.origin !== AIS_ORIGIN || url.username || url.password)
    throw new ProtocolError('UPSTREAM_URL_REJECTED');
  return url;
}
export async function readLimited(
  response: Response,
  limit = 2 * 1024 * 1024,
): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new ProtocolError('RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
export type AisPage = { url: string; html: string };
export class AisSession {
  readonly jar: CookieJar;
  private readonly transport: typeof fetch;
  private readonly deadline = Date.now() + 90000;
  constructor(transport: typeof fetch = fetch, stored?: SerializedCookieJar) {
    this.transport = transport;
    this.jar = stored ? CookieJar.deserializeSync(stored) : new CookieJar();
  }
  async request(
    path: string,
    fields?: URLSearchParams,
    timeoutMs = 20000,
  ): Promise<{ url: string; bytes: Uint8Array; type: string }> {
    let url = aisUrl(path),
      body = fields,
      method = fields ? 'POST' : 'GET';
    let retried = false;
    const remaining = this.deadline - Date.now();
    if (remaining <= 0) throw new ProtocolError('UPSTREAM_TIMEOUT');
    const signal = AbortSignal.timeout(Math.min(timeoutMs, 20000, remaining));
    for (let redirects = 0; redirects < 6; redirects++) {
      const headers = new Headers({
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,image/*',
      });
      const cookie = await this.jar.getCookieString(url.href);
      if (cookie) headers.set('Cookie', cookie);
      if (body) headers.set('Content-Type', 'application/x-www-form-urlencoded');
      let response: Response;
      const transport = this.transport;
      try {
        response = await transport(url, {
          method,
          headers,
          body,
          redirect: 'manual',
          signal,
          cache: 'no-store',
        });
      } catch (error) {
        // Diagnostic category only: never serialize requests, URLs with queries or cookies.
        console.error(
          JSON.stringify({
            event: 'upstream_transport_failed',
            errorType: error instanceof Error ? error.name : 'unknown',
          }),
        );
        throw new ProtocolError('UPSTREAM_NETWORK_ERROR');
      }
      for (const cookie of response.headers.getSetCookie())
        await this.jar.setCookie(cookie, url.href);
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        const location = response.headers.get('Location');
        if (!location) throw new ProtocolError('REDIRECT_CHANGED');
        url = aisUrl(location, url.href);
        if ([301, 302, 303].includes(response.status)) {
          body = undefined;
          method = 'GET';
        }
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        console.error(
          JSON.stringify({
            event: 'upstream_http_failed',
            status: response.status,
            cacheStatus: [
              'HIT',
              'MISS',
              'BYPASS',
              'DYNAMIC',
              'EXPIRED',
              'STALE',
              'REVALIDATED',
              'UPDATING',
            ].includes(response.headers.get('cf-cache-status') || '')
              ? response.headers.get('cf-cache-status')
              : 'unknown',
            path: url.pathname.replace(/(\/Temp\/Captcha\/).*/i, '$1[redacted]'),
            method,
          }),
        );
        // Retry only a read that began as GET, never a credential or WebForms POST.
        // Reuse cookies, the original abort signal and the overall session deadline.
        if (
          !fields &&
          method === 'GET' &&
          !retried &&
          [500, 502, 503, 504].includes(response.status) &&
          !signal.aborted
        ) {
          retried = true;
          await new Promise((resolve) => setTimeout(resolve, 250));
          if (!signal.aborted) {
            redirects--;
            continue;
          }
        }
        throw new ProtocolError(`UPSTREAM_HTTP_${response.status}`);
      }
      return {
        url: url.href,
        bytes: await readLimited(response),
        type: response.headers.get('Content-Type') || '',
      };
    }
    throw new ProtocolError('TOO_MANY_REDIRECTS');
  }
  async page(path: string, fields?: URLSearchParams, timeoutMs = 20000): Promise<AisPage> {
    const response = await this.request(path, fields, timeoutMs);
    if (!response.type.includes('text/html')) throw new ProtocolError('UPSTREAM_CONTENT_CHANGED');
    const charset = /charset\s*=\s*([\w-]+)/i.exec(response.type)?.[1] || 'utf-8';
    return { url: response.url, html: new TextDecoder(charset).decode(response.bytes) };
  }
}
