// Disposable Linux benchmark on this computer. No host ports, school traffic or production DB.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const execute = promisify(execFile);
const id = `ntouer-load-${randomBytes(5).toString('hex')}`;
const cores = Number(process.env.LOAD_CPUS || 4),
  memory = Number(process.env.LOAD_MEMORY_GIB || 8);
if (
  !Number.isInteger(cores) ||
  cores < 1 ||
  cores > 32 ||
  !Number.isInteger(memory) ||
  memory < 1 ||
  memory > 64
)
  throw Error('Invalid container resources');
async function docker(...args) {
  return execute('docker', args, {
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
    timeout: 90000000,
  });
}
mkdirSync('output', { recursive: true });
try {
  await docker('volume', 'create', id);
  await docker(
    'run',
    '--rm',
    '--network',
    'none',
    '--no-healthcheck',
    '--user',
    '0',
    '--mount',
    `type=volume,source=${id},target=/app/output`,
    'ntouer-node-api:local',
    'chown',
    'node:node',
    '/app/output',
  );
  const args = [
    'run',
    '--name',
    id,
    '--network',
    'none',
    '--cpus',
    String(cores),
    '--memory',
    `${memory}g`,
    '--read-only',
    '--tmpfs',
    '/tmp',
    '--mount',
    `type=volume,source=${id},target=/app/output`,
  ];
  for (const directory of ['scripts', 'src', 'backend', 'packages'])
    args.push(
      '--mount',
      `type=bind,source=${resolve(directory)},target=/app/${directory},readonly`,
    );
  for (const key of [
    'LOAD_SECONDS',
    'LOAD_LOGINS_PER_SECOND',
    'LOAD_SCHOOL_DELAY_MS',
    'OCR_WORKERS',
    'NODE_LOGIN_IP_LIMIT',
    'NODE_MAX_IN_FLIGHT',
  ])
    if (process.env[key]) args.push('-e', `${key}=${process.env[key]}`);
  args.push(
    '-e',
    'LOAD_OCR=real',
    'ntouer-node-api:local',
    'node',
    'scripts/measure-node-sync.mjs',
  );
  let result;
  try {
    result = await docker(...args);
  } catch (error) {
    result = error;
    process.exitCode = 1;
  }
  writeFileSync(`output/${id}.log`, (result.stdout || '') + (result.stderr || ''));
  const report = JSON.parse(result.stdout || '{}');
  if (!report.kind) throw Error(`Container failed; see output/${id}.log`);
  report.container = {
    cpus: cores,
    memoryGiB: memory,
    storage: 'Docker local volume (Linux filesystem)',
    network: 'none',
  };
  report.reportPath = `output/${id}.json`;
  writeFileSync(report.reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await docker('rm', '-f', id).catch(() => {});
  await docker('volume', 'rm', id).catch(() => {});
}
