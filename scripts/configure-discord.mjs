import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';
import { sendDiscord } from '../backend/monitoring/discord.ts';

// Deliberately load only the webhook; never send school credentials to Cloudflare here.
const environment = process.argv[2];
if (!['staging', 'production'].includes(environment))
  throw new Error('Specify staging or production; production changes require release approval.');
const { DISCORD_WEBHOOK_URL: webhook } = parseEnv(await readFile('.dev.vars', 'utf8'));
if (!webhook) throw new Error('DISCORD_WEBHOOK_URL is not configured');
try {
  await sendDiscord(
    webhook,
    `NTOUer [${environment}] 連線測試：Discord 異常通知管道設定成功。這是設定測試，不代表教務系統發生異常；目前監測範圍為公開登入頁。`,
  );
} catch {
  console.error('Discord connection test failed; no secret was uploaded.');
  process.exit(1);
}
// Do not inherit or forward raw CLI output in case a future version echoes stdin.
const child = spawn(
  process.execPath,
  [
    'node_modules/wrangler/bin/wrangler.js',
    'secret',
    'put',
    'DISCORD_WEBHOOK_URL',
    '--env',
    environment,
  ],
  { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
);
child.stdout.resume();
child.stderr.resume();
child.stdin.end(webhook);
child.on('error', () => {
  console.error('Could not start Wrangler.');
  process.exitCode = 1;
});
child.on('close', (code) => {
  console.log(
    code === 0
      ? 'Discord test delivered; Cloudflare webhook secret configured.'
      : 'Cloudflare secret upload failed.',
  );
  process.exitCode = code === 0 ? 0 : 1;
});
