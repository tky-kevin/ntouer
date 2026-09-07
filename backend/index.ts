import { handleRequest } from './api.ts';
import { runMonitor } from './monitoring/health.ts';
export { handleRequest };
export default {
  fetch: handleRequest,
  async scheduled(_event, env) {
    await runMonitor(env);
    await env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(Math.floor(Date.now() / 1000)).run();
  },
} satisfies ExportedHandler<ApiEnv>;
