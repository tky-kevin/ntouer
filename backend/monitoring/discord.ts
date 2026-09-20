import { readLimited } from '../adapters/ntou/http.ts';
// Only this module knows Discord's transport; messages must contain no student data.
export async function sendDiscord(
  webhook: string,
  content: string,
  transport: typeof fetch = fetch,
): Promise<string> {
  let url: URL;
  try {
    url = new URL(webhook);
  } catch {
    throw new Error('INVALID_WEBHOOK');
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'discord.com' ||
    url.port ||
    url.username ||
    url.password ||
    !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname)
  )
    throw new Error('INVALID_WEBHOOK');
  url.search = '?wait=true';
  let response: Response;
  try {
    response = await transport(url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
  } catch (error) {
    const code =
      error instanceof Error && /illegal invocation/i.test(error.message)
        ? 'WEBHOOK_TRANSPORT_INVOCATION'
        : 'WEBHOOK_TRANSPORT_FAILED';
    throw new Error(code);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`WEBHOOK_HTTP_${response.status}`);
  }
  let receipt;
  try {
    receipt = JSON.parse(new TextDecoder().decode(await readLimited(response, 16384)));
  } catch {
    throw new Error('WEBHOOK_RECEIPT_INVALID');
  }
  if (!receipt || typeof receipt.id !== 'string' || !/^\d+$/.test(receipt.id))
    throw new Error('WEBHOOK_RECEIPT_INVALID');
  return receipt.id;
}
