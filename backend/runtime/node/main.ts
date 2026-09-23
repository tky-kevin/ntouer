import { once } from 'node:events';
import { nodeRuntime } from './index.ts';
import { createNodeServer } from './server.ts';
import { nodeConfig } from './config.ts';
import { openNodeStorage } from './sqlite.ts';
import { localOcrPool } from './ocr-pool.ts';
import { startMaintenance } from './lifecycle.ts';

async function main() {
  const config = nodeConfig({
    ...process.env,
    ...(process.argv.includes('--production') ? { NODE_ENV: 'production' } : {}),
  });
  const storage = openNodeStorage(config.database, Date.now, config.loginIpLimit);
  const ocr = config.python
    ? localOcrPool({ python: config.python, workers: config.ocrWorkers })
    : undefined;
  const runtime = nodeRuntime({
    ...config.runtime,
    sessions: storage.sessions,
    MONITOR: storage.MONITOR,
    LOGIN_LIMITER: storage.LOGIN_LIMITER,
    solveCaptcha: ocr?.solve,
  });
  const server = createNodeServer(runtime, config.apiOrigin, { maxInFlight: config.maxInFlight });
  try {
    await ocr?.check();
    server.listen(config.port, config.host);
    await once(server, 'listening');
  } catch {
    await ocr?.close();
    storage.close();
    throw new Error('NODE_START_FAILED');
  }
  const maintenance = startMaintenance(runtime, config.scheduler);
  console.log(
    JSON.stringify({
      event: 'node_started',
      port: config.port,
      storage: config.database === ':memory:' ? 'memory' : 'sqlite',
      ocr: ocr ? 'local' : 'not_configured',
      ocrWorkers: ocr ? config.ocrWorkers : 0,
      loginIpLimit: config.loginIpLimit,
      maxInFlight: config.maxInFlight,
    }),
  );
  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const drain = new Promise<void>((resolve) => server.close(() => resolve()));
    const deadline = setTimeout(() => {
      console.error(JSON.stringify({ event: 'node_shutdown_timeout' }));
      server.closeAllConnections();
      if (ocr) void ocr.close().finally(() => process.exit(1));
      else process.exit(1);
    }, 100000);
    deadline.unref();
    await Promise.all([drain, maintenance.stop()]);
    await ocr?.close();
    clearTimeout(deadline);
    storage.close();
    console.log(JSON.stringify({ event: 'node_stopped' }));
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => {
      void shutdown();
    });
}
main().catch(() => {
  console.error(
    JSON.stringify({
      event: 'node_start_failed',
      hint: 'Check Node configuration, database permissions and local OCR installation.',
    }),
  );
  process.exitCode = 1;
});
