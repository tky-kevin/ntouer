import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import {
  externalTargets,
  notifyExternal,
  parseAlertState,
  probeExternal,
} from '../backend/monitoring/external.ts';
import { sendDiscord, verifyDiscordReceipt } from '../backend/monitoring/discord.ts';

const directory = 'artifacts';
const statePath = `${directory}/external-monitor-state.json`;
const mode = process.argv[2] ?? 'check';

async function loadState() {
  try {
    if ((await stat(statePath)).size > 4096) throw new Error('INVALID_ALERT_STATE');
    return parseAlertState(JSON.parse(await readFile(statePath, 'utf8')), Date.now());
  } catch (error) {
    if (error?.code === 'ENOENT') return { version: 1, lastNotification: null };
    throw new Error('INVALID_ALERT_STATE');
  }
}

async function main() {
  if (!['check', 'monitor', 'drill'].includes(mode) || process.argv.length > 3)
    throw new Error('INVALID_MODE');
  const webhook = process.env.EXTERNAL_MONITOR_WEBHOOK_URL;
  if (mode !== 'check' && !webhook) throw new Error('WEBHOOK_REQUIRED');
  await mkdir(directory, { recursive: true });
  const notify = (message) => sendDiscord(webhook, message);
  if (mode === 'drill') {
    // Explicit opt-in only; isolated from operational cache, no fabricated public status.
    let state = { version: 1, lastNotification: null };
    for (const code of ['UNREACHABLE', 'OK']) {
      const report = {
        checkedAt: new Date().toISOString(),
        results: externalTargets.map(({ id }) => ({ target: id, code })),
      };
      const result = await notifyExternal(
        report,
        state,
        async (message) => {
          const id = await notify(message);
          if (!(await verifyDiscordReceipt(webhook, id, message)))
            throw new Error('DRILL_RECEIPT_FAILED');
          return id;
        },
        true,
      );
      if (result.delivery !== 'sent') throw new Error('DRILL_DELIVERY_FAILED');
      state = result.state;
      console.log(
        JSON.stringify({
          event: 'external_monitor_drill',
          kind: state.lastNotification.kind,
          delivery: 'sent',
          receiptVerified: true,
        }),
      );
    }
    return;
  }
  const state = mode === 'monitor' ? await loadState() : null;
  const report = await probeExternal();
  const result = state ? await notifyExternal(report, state, notify) : { delivery: 'none' };
  if (state) {
    await writeFile(`${statePath}.tmp`, JSON.stringify(result.state) + '\n');
    await rename(`${statePath}.tmp`, statePath);
  }
  await writeFile(
    `${directory}/external-monitor-report.json`,
    JSON.stringify({ ...report, delivery: result.delivery }, null, 2) + '\n',
  );
  console.log(JSON.stringify({ ...report, delivery: result.delivery }));
  if (report.results.some(({ code }) => code !== 'OK') || result.delivery === 'failed')
    process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  const safeCodes = [
    'INVALID_MODE',
    'WEBHOOK_REQUIRED',
    'INVALID_ALERT_STATE',
    'DRILL_DELIVERY_FAILED',
  ];
  console.error(
    JSON.stringify({
      event: 'external_monitor_failed',
      code: safeCodes.includes(error?.message) ? error.message : 'MONITOR_FAILED',
    }),
  );
  process.exitCode = 1;
}
