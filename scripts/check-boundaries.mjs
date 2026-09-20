import fs from 'node:fs';
import path from 'node:path';
const violations = [];
// A citation link is navigation metadata, not a school-protocol endpoint.
const referenceLinks = new Set([
  'https://academic.ntou.edu.tw/p/405-1005-19661,c3442.php?Lang=zh-tw',
]);
function scan(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) {
      scan(file);
      continue;
    }
    if (!/\.[cm]?[jt]sx?$/.test(file) || /\.test\./.test(file)) continue;
    const source = fs.readFileSync(file, 'utf8');
    const frontend = file.startsWith('src/');
    for (const match of source.matchAll(/(?:from\s*|import\s*\(|import\s*)['"]([^'"]+)['"]/g)) {
      const value = match[1];
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), value));
      if (/^(backend|edge)\//.test(resolved)) violations.push(file + ': server import ' + value);
      if (/^(?:@capacitor\/|@ionic-native\/)/.test(value) && !file.startsWith('src/platform/'))
        violations.push(file + ': native plugin outside platform adapter');
    }
    for (const match of source.matchAll(/https?:\/\/[^/\s'"]*ntou\.edu\.tw[^\s'"]*/g))
      if (!referenceLinks.has(match[0])) violations.push(file + ': direct upstream URL');
    if (frontend && !file.startsWith('src/platform/') && /\bfetch\s*\(/.test(source))
      violations.push(file + ': use the shared API client');
  }
}
scan('src');
scan('packages');
if (violations.length) {
  console.error(violations.join('\n'));
  process.exit(1);
}
console.log('Architecture boundaries passed.');

// Shared backend must compile without either deployment SDK. Runtime ports are type-only.
function scanBackend(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) {
      scanBackend(file);
      continue;
    }
    if (
      !file.endsWith('.ts') ||
      file.endsWith('.d.ts') ||
      file.includes('.test.') ||
      file.startsWith('backend/runtime/') ||
      file === 'backend/index.ts'
    )
      continue;
    const source = fs.readFileSync(file, 'utf8');
    if (
      /\b(?:ApiEnv|D1Database|KVNamespace|ExportedHandler)\b|CF-Connecting-IP/.test(source) ||
      /from\s*['"][^'"]*(?:runtime\/(?:cloudflare|node)|cloudflare:|node:|@cloudflare\/)/.test(
        source,
      )
    ) {
      throw new Error(file + ': deployment-specific dependency outside runtime');
    }
  }
}
scanBackend('backend');
