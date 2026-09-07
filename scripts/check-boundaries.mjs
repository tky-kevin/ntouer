import fs from 'node:fs';
import path from 'node:path';
const violations = [];
function scan(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) { scan(file); continue; }
    if (!/\.[cm]?[jt]sx?$/.test(file) || /\.test\./.test(file)) continue;
    const source = fs.readFileSync(file, 'utf8');
    const frontend = file.startsWith('src/');
    for (const match of source.matchAll(/(?:from\s*|import\s*\(|import\s*)['"]([^'"]+)['"]/g)) {
      const value = match[1];
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), value));
      if (/^(backend|edge)\//.test(resolved)) violations.push(file + ': server import ' + value);
      if (/^(?:@capacitor\/|@ionic-native\/)/.test(value) && !file.startsWith('src/platform/')) violations.push(file + ': native plugin outside platform adapter');
    }
    if (/https?:\/\/[^/\s'"]*ntou\.edu\.tw/.test(source)) violations.push(file + ': direct upstream URL');
    if (frontend && !file.startsWith('src/platform/') && /\bfetch\s*\(/.test(source)) violations.push(file + ': use the shared API client');
  }
}
scan('src'); scan('packages');
if (violations.length) { console.error(violations.join('\n')); process.exit(1); }
console.log('Architecture boundaries passed.');
