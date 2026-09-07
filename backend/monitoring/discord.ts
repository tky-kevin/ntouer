// Only this module knows Discord's transport; messages must contain no student data.
export async function sendDiscord(webhook: string, content: string, transport: typeof fetch = fetch): Promise<void> {
  const url = new URL(webhook);
  if (url.protocol !== 'https:' || url.hostname !== 'discord.com' || url.port || url.username || url.password || !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname)) throw new Error('INVALID_WEBHOOK');
  url.search = '?wait=true';
  const response = await transport(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error('WEBHOOK_FAILED');
}
