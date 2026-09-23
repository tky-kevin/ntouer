import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { localOcr } from './ocr.ts';

function launch(script: string) {
  return () =>
    spawn(process.execPath, ['-e', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
}
const protocol = `console.log(JSON.stringify({ready:true})); process.stdin.setEncoding('utf8');`;
test('OCR sends only an image, reuses its worker and rejects unsafe input or concurrent jobs', async () => {
  let launches = 0;
  const worker = launch(
    protocol +
      `process.stdin.on('data', line => {
    const value = JSON.parse(line);
    if (Object.keys(value).join() !== 'image' || value.image !== 'AQID') process.exit(1);
    setTimeout(() => console.log(JSON.stringify({code:'AB12'})), 50);
  });`,
  );
  const ocr = localOcr({
    python: 'unused',
    launch: () => {
      launches++;
      return worker();
    },
  });
  try {
    await ocr.check();
    const pending = ocr.solve(new Uint8Array([1, 2, 3]), 'image/png');
    await assert.rejects(ocr.solve(new Uint8Array([1]), 'image/png'), /CAPTCHA_FAILED/);
    assert.equal(await pending, 'AB12');
    assert.equal(await ocr.solve(new Uint8Array([1, 2, 3]), 'image/png'), 'AB12');
    for (const [bytes, type] of [
      [new Uint8Array(), 'image/png'],
      [new Uint8Array(262145), 'image/png'],
      [new Uint8Array([1]), 'text/html'],
    ] as const)
      await assert.rejects(ocr.solve(bytes, type), /CAPTCHA_FAILED/);
    assert.equal(launches, 1);
  } finally {
    await ocr.close();
  }
  await assert.rejects(ocr.check(), /CAPTCHA_FAILED/);
});
for (const mode of ['exit', 'hang', 'oversize', 'malformed']) {
  test(`OCR ${mode} fails closed, discards diagnostics and can restart`, async () => {
    let count = 0;
    const ocr = localOcr({
      python: 'unused',
      timeoutMs: 1500,
      launch: () => {
        count++;
        return launch(
          protocol +
            `process.stdin.on('data', () => { process.stderr.write('private diagnostic'); ${
              count > 1
                ? `console.log('{"code":"CD34"}');`
                : mode === 'exit'
                  ? 'process.exit(1);'
                  : mode === 'oversize'
                    ? `console.log('x'.repeat(1000));`
                    : mode === 'malformed'
                      ? `console.log('not json');`
                      : ''
            } });`,
        )();
      },
    });
    try {
      await assert.rejects(
        ocr.solve(new Uint8Array([1]), 'image/png'),
        (error: Error) => error.message === 'CAPTCHA_FAILED',
      );
      assert.equal(await ocr.solve(new Uint8Array([1]), 'image/png'), 'CD34');
    } finally {
      await ocr.close();
    }
  });
}
test('OCR startup timeout, spawn failure and shutdown reject outstanding work', async () => {
  const failed = localOcr({
    python: 'unused',
    timeoutMs: 100,
    launch: launch('setInterval(() => {}, 1000)'),
  });
  await assert.rejects(failed.check(), /CAPTCHA_FAILED/);
  await failed.close();
  const missing = localOcr({ python: 'this-python-does-not-exist' });
  await assert.rejects(missing.check(), /CAPTCHA_FAILED/);
  await missing.close();
  const active = localOcr({
    python: 'unused',
    launch: launch(protocol + 'process.stdin.resume();'),
  });
  await active.check();
  const work = assert.rejects(active.solve(new Uint8Array([1]), 'image/png'), /CAPTCHA_FAILED/);
  await Promise.resolve();
  await active.close();
  await work;
});
