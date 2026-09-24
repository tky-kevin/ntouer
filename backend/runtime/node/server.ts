import { createServer, type ServerResponse } from 'node:http';
import type { Runtime } from '../ports.ts';
import { handleRequest } from '../../api.ts';
import { NODE_DEFAULT_MAX_IN_FLIGHT } from './config.ts';

function reject(outgoing: ServerResponse, status: number) {
  const requestId = crypto.randomUUID();
  outgoing.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Request-Id': requestId,
    Connection: 'close',
    ...(status === 503 ? { 'Retry-After': '5' } : {}),
  });
  outgoing.end(
    JSON.stringify({
      error: {
        code:
          status === 503 ? 'SERVICE_BUSY' : status === 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST',
        message:
          status === 503
            ? '服務忙碌中，請稍後重試。'
            : status === 500
              ? '服務暫時無法處理請求'
              : '請求格式或大小不符',
      },
      requestId,
    }),
  );
}

// No proxy header trust. The configured origin, never Host, defines CSRF same-origin.
export function createNodeServer(
  runtime: Runtime,
  origin: string,
  options: { maxInFlight?: number } = {},
) {
  const maximum = options.maxInFlight ?? NODE_DEFAULT_MAX_IN_FLIGHT;
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 256)
    throw Error('INVALID_NODE_MAX_IN_FLIGHT');
  let inFlight = 0;
  const base = new URL(origin);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash
  )
    throw new Error('Invalid API origin');
  const server = createServer(async (incoming, outgoing) => {
    // Keep health probes available under load. Reject before reading bodies or contacting school.
    const counted = !(incoming.method === 'GET' && incoming.url === '/api/v1/health');
    if (counted && inFlight >= maximum) {
      reject(outgoing, 503);
      incoming.resume();
      return;
    }
    if (counted) inFlight++;
    try {
      const path = incoming.url || '/';
      if (!path.startsWith('/') || path.startsWith('//') || /[\\#\s]/.test(path)) {
        reject(outgoing, 400);
        incoming.resume();
        return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of incoming) {
        length += chunk.length;
        if (length > 4096) {
          reject(outgoing, 413);
          incoming.resume();
          return;
        }
        chunks.push(Buffer.from(chunk));
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers))
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      const method = incoming.method || 'GET';
      // Prefix prevents absolute-form URLs from overriding the trusted origin.
      const request = new Request(base.origin + path, {
        method,
        headers,
        ...(!['GET', 'HEAD'].includes(method) ? { body: Buffer.concat(chunks) } : {}),
      });
      const response = await handleRequest(request, runtime, {
        clientIp: incoming.socket.remoteAddress || 'unknown',
      });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!outgoing.headersSent && !outgoing.destroyed) reject(outgoing, 500);
      else outgoing.end();
    } finally {
      if (counted) inFlight--;
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}
