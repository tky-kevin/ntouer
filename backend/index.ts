import { handleRequest } from './api.ts';
import { cloudflareRuntime, scheduledRuntime } from './runtime/cloudflare/index.ts';
import { runScheduled } from './scheduled.ts';
export { handleRequest };
export default {
  fetch(request, env) {
    return handleRequest(request, cloudflareRuntime(env), {
      clientIp: request.headers.get('CF-Connecting-IP') || 'unknown',
    });
  },
  async scheduled(event, env) {
    return runScheduled(await scheduledRuntime(env), {
      trigger: 'cloudflare-cron',
      cron: event.cron,
      scheduledAt: new Date(event.scheduledTime).toISOString(),
      release: env.RELEASE_SHA,
    });
  },
} satisfies ExportedHandler<ApiEnv>;
