import { chromium } from 'playwright';
import * as ui from './browser-ui.mjs';
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const base = 'http://127.0.0.1:4173';
const selected = process.argv.slice(2);
const files = (await readdir('scripts'))
  .filter(
    (f) =>
      /^verify-.*-browser\.js$/.test(f) &&
      (!selected.length || selected.some((s) => f.includes(s))),
  )
  .sort();
if (!files.length) throw Error('No browser scenarios matched');
await mkdir('output/playwright', { recursive: true });
try {
  await fetch(base, { signal: AbortSignal.timeout(500) });
  throw Error(
    'Port 4173 is already in use; stop its preview before running isolated browser tests.',
  );
} catch (error) {
  if (error.message.includes('already in use')) throw error;
}
const server = spawn(
  process.execPath,
  [
    'node_modules/vite/bin/vite.js',
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    '4173',
    '--strictPort',
  ],
  { stdio: 'pipe', windowsHide: true },
);
let serverError = '';
server.stderr.on('data', (data) => {
  serverError += data;
});
server.stdout.resume();
let browser;
const results = [];
try {
  for (let i = 0; ; i++) {
    if (server.exitCode !== null || i > 60) throw Error('Preview failed: ' + serverError);
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await delay(200);
  }
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  for (const file of files) {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      serviceWorkers: /backup-import|preferences/.test(file) ? 'allow' : 'block',
      timezoneId: 'Asia/Taipei',
    });
    // Every API must be stubbed by a scenario. Never proxy a missed route to a server.
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname.startsWith('/api/'))
        return route.fulfill({
          status: 501,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'INTERNAL_ERROR', message: 'Missing synthetic transport' },
            requestId: 'browser-fixture',
          }),
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date('2026-09-16T12:00:00+08:00'));
    let timer;
    try {
      const source = await readFile(`scripts/${file}`, 'utf8');
      const verify = new Function('ui', `${source}\nreturn verify;`)(ui);
      const result = await Promise.race([
        verify(page),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Scenario exceeded 120 seconds')), 120000);
        }),
      ]);
      results.push({ file, passed: true, result });
      console.log(`PASS ${file}`);
    } catch (error) {
      results.push({ file, passed: false, error: String(error) });
      await page
        .screenshot({ path: `output/playwright/failure-${file}.png`, fullPage: true })
        .catch(() => {});
      console.error(`FAIL ${file}: ${error}`);
      process.exitCode = 1;
    } finally {
      clearTimeout(timer);
      await context.close();
    }
  }
} finally {
  await writeFile('output/playwright/results.json', JSON.stringify(results, null, 2));
  await browser?.close();
  server.kill();
}
