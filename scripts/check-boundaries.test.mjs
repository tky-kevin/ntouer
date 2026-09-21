import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSource, checkTree } from './check-boundaries.mjs';

test('actual source tree respects boundaries, including edge and contracts', () =>
  assert.deepEqual(checkTree(), []));
for (const [file, source] of [
  ['edge/index.ts', "export { parse } from '../backend/adapters/ntou/protocol';"],
  ['edge/index.ts', "const x = import('../backend/adapters/ntou/protocol');"],
  ['edge/index.ts', "fetch('https://example.com')"],
  ['packages/contracts/index.ts', "import 'react';"],
  ['packages/contracts/index.ts', "export * from '../api-client';"],
  ['packages/api-client/index.ts', "export * from 'react';"],
  ['src/view.tsx', "const value = globalThis.fetch('/api/v1/calendar')"],
  ['backend/sync.ts', "export * from './runtime/cloudflare/session';"],
])
  test(`reject ${file}: ${source}`, () => assert.ok(checkSource(file, source).length));
test('gateway bindings, pure DTO imports and comments are allowed', () => {
  assert.deepEqual(
    checkSource('edge/index.ts', 'env.API.fetch(request); env.ASSETS.fetch(request);'),
    [],
  );
  assert.deepEqual(
    checkSource(
      'packages/contracts/validation.ts',
      "import type { Course } from './index'; // import 'react';",
    ),
    [],
  );
});
