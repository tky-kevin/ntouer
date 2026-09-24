import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { checkDocument } from './check-docs.mjs';

test('relative inline, image and reference destinations detect missing or deleted files', () => {
  const errors = checkDocument(
    'docs/guide.md',
    '[one](gone.md) ![image](gone.png)\n[ref]: gone.ts',
    () => false,
  );
  assert.equal(errors.length, 3);
});
test('valid relative files decode spaces and ignore anchors and titles', () => {
  const visited = [];
  assert.deepEqual(
    checkDocument(
      'docs/guide.md',
      '[one](../README.md#start) [two](<my file.md> "title")\n[ref]: my%20file.md',
      (file) => {
        visited.push(file);
        return true;
      },
    ),
    [],
  );
  assert.deepEqual(visited, [
    resolve('README.md'),
    resolve('docs/my file.md'),
    resolve('docs/my file.md'),
  ]);
});
test('external links, local anchors and fenced examples do not cause file probes', () => {
  assert.deepEqual(
    checkDocument(
      'README.md',
      '[web](https://example.com) [mail](mailto:a@example.com) [anchor](#x)\n```md\n[example](missing.md)\n```\n',
      () => assert.fail('unexpected file probe'),
    ),
    [],
  );
  assert.match(checkDocument('README.md', '[bad](%xx)', () => true)[0], /invalid destination/);
});
