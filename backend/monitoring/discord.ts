import { readLimited } from '../http/read-limited.ts';
function webhookUrl(webhook: string): URL {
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
  return url;
}

// Only this module knows Discord's transport; messages must contain no student data.
export async function sendDiscord(
  webhook: string,
  content: string,
  transport: typeof fetch = fetch,
): Promise<string> {
  const url = webhookUrl(webhook);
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

// Authorized drills read back their own message; never return channel/user metadata.
export async function verifyDiscordReceipt(
  webhook: string,
  id: string,
  expectedContent: string,
  transport: typeof fetch = fetch,
): Promise<boolean> {
  try {
    if (!/^\d+$/.test(id)) return false;
    const url = webhookUrl(webhook);
    url.pathname += `/messages/${id}`;
    url.search = '';
    const response = await transport(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return false;
    }
    const message = JSON.parse(new TextDecoder().decode(await readLimited(response, 32768)));
    return (
      message?.id === id &&
      message.content === expectedContent &&
      message.mention_everyone === false &&
      Array.isArray(message.mentions) &&
      message.mentions.length === 0
    );
  } catch {
    return false;
  }
}
