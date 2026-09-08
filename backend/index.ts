import { handleRequest } from './api.ts';
import { cloudflareRuntime } from './runtime/cloudflare/index.ts';
import { runScheduled } from './scheduled.ts';
export { handleRequest };
export default {
  fetch(request, env) { return handleRequest(request, cloudflareRuntime(env), { clientIp: request.headers.get('CF-Connecting-IP') || 'unknown' }); },
  scheduled(_event, env) { return runScheduled(cloudflareRuntime(env)); },
} satisfies ExportedHandler<ApiEnv>;
