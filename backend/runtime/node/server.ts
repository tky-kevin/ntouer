import { createServer } from 'node:http';
import type { Runtime } from '../ports.ts';
import { handleRequest } from '../../api.ts';

// No proxy header trust. The configured origin, never Host, defines CSRF same-origin.
export function createNodeServer(runtime: Runtime, origin: string) {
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
    try {
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of incoming) {
        length += chunk.length;
        if (length > 4096) {
          outgoing.writeHead(413, { 'Cache-Control': 'no-store' });
          outgoing.end();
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
      const path = incoming.url || '/';
      if (!path.startsWith('/') || path.startsWith('//')) {
        outgoing.writeHead(400);
        outgoing.end();
        return;
      }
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
      if (!outgoing.headersSent) outgoing.writeHead(500, { 'Cache-Control': 'no-store' });
      outgoing.end();
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}
