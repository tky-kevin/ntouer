import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import { isBuiltin } from 'node:module';

const referenceLinks = new Set([
  'https://academic.ntou.edu.tw/p/405-1005-19661,c3442.php?Lang=zh-tw',
]);
export function checkSource(file, source) {
  const violations = [];
  const report = (message) => violations.push(`${file}: ${message}`);
  const frontend = file.startsWith('src/');
  const edge = file.startsWith('edge/');
  const contracts = file.startsWith('packages/contracts/');
  const client = file.startsWith('packages/api-client/');
  const backend = file.startsWith('backend/');
  const sharedBackend =
    file.startsWith('backend/') &&
    !file.startsWith('backend/runtime/') &&
    file !== 'backend/index.ts';
  const ast = parse(source, {
    sourceType: 'unambiguous',
    plugins: ['typescript', ...(file.endsWith('x') ? ['jsx'] : [])],
  });
  function dependency(value) {
    const resolved = value.startsWith('.')
      ? path.posix.normalize(path.posix.join(path.posix.dirname(file), value))
      : value;
    if ((frontend || client || contracts) && /^(backend|edge)\//.test(resolved))
      report('server import ' + value);
    if (backend && /^(src|edge|packages\/api-client)(\/|$)/.test(resolved))
      report('backend cannot import client or presentation logic ' + value);
    if ((frontend || client) && /^(cheerio|tough-cookie)(\/|$)/.test(value))
      report('school parser and cookie dependencies belong in backend adapters ' + value);
    if (edge && /^(backend|src|packages)\//.test(resolved))
      report('gateway cannot import application logic ' + value);
    if (contracts && !resolved.startsWith('packages/contracts/'))
      report('contracts must be platform independent ' + value);
    if (
      client &&
      (/^(src|edge|backend)\//.test(resolved) ||
        isBuiltin(value) ||
        /^(react(?:-dom)?(?:\/|$)|@cloudflare\/|cloudflare:|@capacitor\/|@ionic-native\/)/.test(
          value,
        ))
    )
      report('HTTP client platform dependency ' + value);
    if (/^(?:@capacitor\/|@ionic-native\/)/.test(value) && !file.startsWith('src/platform/'))
      report('native plugin outside platform adapter');
    if (
      sharedBackend &&
      (isBuiltin(value) ||
        /runtime\/(?:cloudflare|node)|^cloudflare:|^@cloudflare\//.test(resolved))
    )
      report('deployment-specific dependency outside runtime');
  }
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (
      [
        'ImportDeclaration',
        'ExportNamedDeclaration',
        'ExportAllDeclaration',
        'ImportExpression',
      ].includes(node.type) &&
      node.source?.type === 'StringLiteral'
    )
      dependency(node.source.value);
    if (node.type === 'TSImportType' && node.argument?.type === 'StringLiteral')
      dependency(node.argument.value);
    if (node.type === 'CallExpression') {
      if (
        (node.callee.type === 'Import' || node.callee.name === 'require') &&
        node.arguments[0]?.type === 'StringLiteral'
      )
        dependency(node.arguments[0].value);
      const directFetch = node.callee.type === 'Identifier' && node.callee.name === 'fetch';
      const globalFetch =
        node.callee.type === 'MemberExpression' &&
        ['globalThis', 'window', 'self'].includes(node.callee.object.name) &&
        (node.callee.computed
          ? node.callee.property.value === 'fetch'
          : node.callee.property.name === 'fetch');
      if (
        (edge || contracts || (frontend && !file.startsWith('src/platform/'))) &&
        (directFetch || globalFetch)
      )
        report('use the shared API client or gateway service binding');
    }
    if (['StringLiteral', 'TemplateElement'].includes(node.type) && !file.startsWith('backend/')) {
      const text = node.type === 'StringLiteral' ? node.value : node.value.raw;
      for (const match of text.matchAll(/https?:\/\/[^/\s'"]*ntou\.edu\.tw[^\s'"]*/g))
        if (!referenceLinks.has(match[0])) report('direct upstream URL');
    }
    for (const [key, value] of Object.entries(node)) {
      if (
        [
          'comments',
          'leadingComments',
          'trailingComments',
          'innerComments',
          'loc',
          'tokens',
        ].includes(key)
      )
        continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object' && typeof value.type === 'string') visit(value);
    }
  }
  visit(ast);
  if (
    sharedBackend &&
    /\b(?:ApiEnv|D1Database|KVNamespace|ExportedHandler)\b|CF-Connecting-IP/.test(source)
  )
    report('deployment-specific dependency outside runtime');
  return violations;
}
export function checkTree(root = '.') {
  const violations = [];
  function scan(directory) {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      const file = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) scan(file);
      else if (/\.[cm]?[jt]sx?$/.test(file) && !/\.test\.|\.d\.ts$/.test(file))
        violations.push(...checkSource(file, fs.readFileSync(path.join(root, file), 'utf8')));
    }
  }
  for (const directory of ['src', 'packages', 'edge', 'backend']) scan(directory);
  return violations;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const violations = checkTree();
  if (violations.length) {
    console.error(violations.join('\n'));
    process.exitCode = 1;
  } else console.log('Architecture boundaries passed.');
}
