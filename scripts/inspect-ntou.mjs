import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';
import path from 'node:path';
const reference = process.argv[2];
if (!reference) throw new Error('Pass the local NTOU-Course-Watcher reference directory.');
const vars = parseEnv(await readFile('.dev.vars', 'utf8'));
const child = spawn(
  path.join(reference, '.venv/Scripts/python.exe'),
  ['scripts/inspect-ntou.py', reference, ...process.argv.slice(3)],
  {
    stdio: ['pipe', 'inherit', 'pipe'],
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  },
);
child.stderr.resume();
child.stdin.end(JSON.stringify({ username: vars.NTOU_USERNAME, password: vars.NTOU_PASSWORD }));
child.on('error', () => {
  console.error('Could not start local Python inspector.');
  process.exitCode = 1;
});
child.on('close', (code) => {
  process.exitCode = code === 0 ? 0 : 1;
});
