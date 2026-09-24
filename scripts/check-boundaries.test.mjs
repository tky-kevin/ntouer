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
  [
    'backend/adapters/ntou/example.ts',
    "import { emptyWorkspace } from '../../../src/platform/workspace-model.ts';",
  ],
  [
    'backend/runtime/node/example.ts',
    "import { emptyWorkspace } from '../../../src/platform/workspace-model.ts';",
  ],
  ['backend/api.ts', "import { createApiClient } from '../packages/api-client/index.ts';"],
  ['backend/api.ts', "import { createApiClient } from '../packages/api-client';"],
  ['packages/api-client/example.ts', "import { load } from 'cheerio';"],
  ['packages/api-client/example.ts', "import { CookieJar } from 'tough-cookie';"],
  ['packages/api-client/example.ts', "export * from 'cheerio/slim';"],
  ['src/view.tsx', "import { load } from 'cheerio';"],
  ['src/platform/example.ts', "import { CookieJar } from 'tough-cookie';"],
  ['src/view.tsx', "window.fetch('/api/v1/snapshot');"],
  ['src/view.tsx', "window['fetch']('/api/v1/snapshot');"],
  ['src/view.tsx', "self.fetch('/api/v1/snapshot');"],
  ['packages/api-client/example.ts', "import { readFile } from 'fs';"],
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

test('platform transport, protocol libraries and backend DTO imports remain allowed', () => {
  for (const [file, source] of [
    ['src/platform/web/transport.ts', 'export const transport = (url) => window.fetch(url);'],
    ['src/platform/capacitor/transport.ts', "import { CapacitorHttp } from '@capacitor/core';"],
    ['packages/api-client/index.ts', "import type { ApiResult } from '../contracts/index.ts';"],
    ['backend/api.ts', "import type { ApiResult } from '../packages/contracts/index.ts';"],
    ['backend/adapters/ntou/http.ts', "import { CookieJar } from 'tough-cookie';"],
    ['backend/adapters/ntou/forms.ts', "import { load } from 'cheerio';"],
    ['backend/runtime/node/server.ts', "import { createServer } from 'node:http';"],
  ])
    assert.deepEqual(checkSource(file, source), []);
});
