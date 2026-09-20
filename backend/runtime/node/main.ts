import { nodeRuntime } from './index.ts';
import { createNodeServer } from './server.ts';
import { runScheduled } from '../../scheduled.ts';
const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
const runtime = nodeRuntime({
  DATA_SOURCE: process.env.DATA_SOURCE || 'ntou',
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || '',
  PUBLIC_WEB_ORIGIN: process.env.PUBLIC_WEB_ORIGIN || 'http://127.0.0.1:5173',
  NTOU_ENTRY_URL: process.env.NTOU_ENTRY_URL || '',
  NTOU_EXPECTED_MARKERS: process.env.NTOU_EXPECTED_MARKERS || '[]',
  DISCORD_WEBHOOK_URL: process.env.DISCORD_WEBHOOK_URL || '',
  SESSION_ENCRYPTION_KEY: process.env.SESSION_ENCRYPTION_KEY,
});
const server = createNodeServer(runtime, process.env.API_ORIGIN || `http://127.0.0.1:${port}`);
// Optional single-process scheduler; no overlapping runs. No monitor traffic by default.
let running = false;
const timer =
  process.env.ENABLE_SCHEDULER === 'true'
    ? setInterval(
        async () => {
          if (running) return;
          running = true;
          try {
            await runScheduled(runtime, { trigger: 'node-timer' });
          } catch {
            console.error('scheduled_job_failed');
          } finally {
            running = false;
          }
        },
        15 * 60 * 1000,
      )
    : undefined;
server.listen(port, '127.0.0.1', () =>
  console.log(`NTOUer Node API: http://127.0.0.1:${port} (ephemeral storage, OCR not configured)`),
);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    clearInterval(timer);
    server.close();
  });
