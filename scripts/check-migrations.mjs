import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const baseline = JSON.parse(readFileSync('releases/storage-baseline.json', 'utf8'));
for (const [file, expected] of Object.entries(baseline.serverMigrations)) {
  const actual = createHash('sha256')
    .update(readFileSync(file, 'utf8').replaceAll('\r\n', '\n'))
    .digest('hex');
  if (actual !== expected)
    throw new Error(`${file} was already deployed: add a new migration instead of editing history`);
}
const source = readFileSync('src/platform/storage.ts', 'utf8');
const version = Number(source.match(/STORAGE_VERSION = (\d+)/)?.[1]);
if (!version || version < baseline.clientVersion)
  throw new Error('Published client storage version cannot decrease');
console.log(
  'Published migration baseline passed. Client format changes also require migration review and regression fixtures.',
);
