import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localOcrPool } from './ocr-pool.ts';

test('OCR pool bounds concurrent images, rejects saturation and reuses failed slots', async () => {
  const pending: { resolve: (code: string) => void; reject: (error: Error) => void }[] = [];
  let checks = 0,
    closes = 0;
  const pool = localOcrPool({
    python: 'unused',
    workers: 2,
    create: () => ({
      check: async () => {
        checks++;
      },
      close: async () => {
        closes++;
      },
      solve: async (image, type) => {
        assert.deepEqual([...image], [1]);
        assert.equal(type, 'image/png');
        return new Promise<string>((resolve, reject) => pending.push({ resolve, reject }));
      },
    }),
  });
  await pool.check();
  assert.equal(checks, 2);
  const a = pool.solve(new Uint8Array([1]), 'image/png');
  const b = pool.solve(new Uint8Array([1]), 'image/png');
  await assert.rejects(pool.solve(new Uint8Array([1]), 'image/png'), /SERVICE_BUSY/);
  assert.equal(pending.length, 2);
  pending[0].resolve('AB12');
  assert.equal(await a, 'AB12');
  const rejected = assert.rejects(b, /worker failed/);
  pending[1].reject(Error('worker failed'));
  await rejected;
  const c = pool.solve(new Uint8Array([1]), 'image/png');
  pending[2].resolve('CD34');
  assert.equal(await c, 'CD34');
  await pool.close();
  assert.equal(closes, 2);
  await assert.rejects(pool.solve(new Uint8Array([1]), 'image/png'), /CAPTCHA_FAILED/);
});

test('partial OCR startup failure closes every model and prevents new work', async () => {
  let models = 0,
    closed = 0;
  const pool = localOcrPool({
    python: 'unused',
    workers: 2,
    create: () => {
      const fails = ++models === 2;
      return {
        check: async () => {
          if (fails) throw Error('startup');
        },
        close: async () => {
          closed++;
        },
        solve: async () => 'AB12',
      };
    },
  });
  await assert.rejects(pool.check(), /startup/);
  assert.equal(closed, 2);
  await assert.rejects(pool.check(), /CAPTCHA_FAILED/);
});
