import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' });
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sha = git('rev-parse', 'HEAD') + (git('status', '--porcelain') ? '-dirty' : '');
run('node_modules/typescript/bin/tsc', '--version');
// npm_execpath is provided by npm run; avoid shell-dependent command composition.
run(process.env.npm_execpath, 'run', 'check');
run('node_modules/vite/bin/vite.js', 'build', '--mode', 'staging', '--outDir', 'dist-staging');
writeFileSync('dist-staging/release.json', JSON.stringify({ channel: 'staging', sha }) + '\n');
run(
  'node_modules/wrangler/bin/wrangler.js',
  'd1',
  'migrations',
  'apply',
  'DB',
  '--env',
  'staging',
  '--remote',
);
run(
  'node_modules/wrangler/bin/wrangler.js',
  'deploy',
  '--env',
  'staging',
  '--var',
  `RELEASE_SHA:${sha}`,
);
run(
  'node_modules/wrangler/bin/wrangler.js',
  'deploy',
  '-c',
  'edge/wrangler.jsonc',
  '--env',
  'staging',
);
console.log(`Staging deployed: ${sha}`);
