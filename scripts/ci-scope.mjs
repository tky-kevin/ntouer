import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const fullScope = () => ({
  core: true,
  browser: true,
  node: true,
  nodeDev: true,
  cloudflare: true,
});

export function classifyFiles(files, full = false) {
  if (full) return fullScope();
  const scope = { core: false, browser: false, node: false, nodeDev: false, cloudflare: false };
  for (const file of files) {
    // Only known documentation locations are cheap. Renames include both old and new paths.
    if (
      /^(?:docs\/.*\.md|(?:README|AGENTS|PRODUCT|DESIGN)\.md|\.github\/pull_request_template\.md)$/.test(
        file,
      )
    )
      continue;
    scope.core = true;
    if (/^(?:src\/|public\/|index\.html$|vite\.config\.ts$)/.test(file)) {
      scope.browser = scope.node = true;
      // Vite also owns development proxying and HMR, beyond the production assets.
      if (file === 'vite.config.ts') scope.nodeDev = true;
    } else if (/^(?:backend\/runtime\/node\/|deploy\/node\/)/.test(file)) {
      scope.node = scope.nodeDev = true;
    } else if (
      /^(?:backend\/runtime\/cloudflare\/|backend\/index\.ts$|backend\/worker-configuration\.d\.ts$|edge\/|wrangler\.jsonc$|migrations\/)/.test(
        file,
      )
    ) {
      scope.cloudflare = true;
    } else {
      // Shared code, tooling, dependencies, CI itself and unknown paths affect every target.
      return fullScope();
    }
  }
  return scope;
}

export function eventScope(eventName, event, diff) {
  // Main and manual candidate runs are never reduced by path classification.
  if (eventName !== 'pull_request') return classifyFiles([], true);
  const base = event?.pull_request?.base?.sha;
  if (typeof base !== 'string' || !/^[a-f0-9]{40}$/.test(base)) throw Error('Missing PR base SHA');
  const paths = diff(base);
  if (typeof paths !== 'string') throw Error('Invalid Git diff output');
  return classifyFiles(paths.split('\0').filter(Boolean));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const eventName = process.env.GITHUB_EVENT_NAME;
  if (!eventName || !process.env.GITHUB_OUTPUT) throw Error('GitHub event and output are required');
  const event =
    eventName === 'pull_request'
      ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
      : {};
  const scope = eventScope(eventName, event, (base) =>
    execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`, '--'], {
      encoding: 'utf8',
    }),
  );
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    Object.entries(scope)
      .map(([key, value]) => `${key}=${value}\n`)
      .join(''),
  );
  console.log(JSON.stringify(scope));
}
