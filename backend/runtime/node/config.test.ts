import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nodeConfig } from './config.ts';

const production = {
  NODE_ENV: 'production',
  API_ORIGIN: 'https://school.example',
  SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  OCR_PYTHON: '/venv/bin/python',
};
test('production config requires HTTPS, key, persistent storage and local OCR', () => {
  const result = nodeConfig(production);
  assert.equal(result.database, 'data/ntouer.sqlite');
  assert.equal(result.runtime.PUBLIC_WEB_ORIGIN, production.API_ORIGIN);
  for (const invalid of [
    { API_ORIGIN: 'http://school.example' },
    { API_ORIGIN: 'https://school.example/path' },
    { API_ORIGIN: 'https://secret@school.example' },
    { API_ORIGIN: 'https://school.example?x=1' },
    { PUBLIC_WEB_ORIGIN: 'http://localhost:5173' },
    { ALLOWED_ORIGINS: '*' },
    { SESSION_ENCRYPTION_KEY: '' },
    { SESSION_ENCRYPTION_KEY: 'secret' },
    { NODE_DATABASE_PATH: ':memory:' },
    { OCR_PYTHON: '' },
    { DATA_SOURCE: 'demo' },
    { DATA_SOURCE: 'typo' },
    { ENABLE_SCHEDULER: 'yes' },
    { ENABLE_SCHEDULER: 'true' },
    { PORT: 'NaN' },
    { PORT: '65536' },
    { HOST: 'host/path' },
    { OCR_WORKERS: '0' },
    { OCR_WORKERS: '9' },
    { NODE_LOGIN_IP_LIMIT: '6001' },
    { NODE_LOGIN_IP_LIMIT: '1.5' },
    { NODE_MAX_IN_FLIGHT: '-1' },
    { NODE_MAX_IN_FLIGHT: '257' },
  ])
    assert.throws(() => nodeConfig({ ...production, ...invalid }));
});
test('development is private and incomplete login remains explicitly unconfigured', () => {
  const result = nodeConfig({});
  assert.equal(result.host, '127.0.0.1');
  assert.equal(result.database, ':memory:');
  assert.equal(result.python, undefined);
  assert.equal(result.scheduler, false);
  assert.equal(result.ocrWorkers, 2);
  assert.equal(result.loginIpLimit, 360);
  assert.equal(result.maxInFlight, 128);
  assert.equal(result.runtime.DATA_SOURCE, 'ntou');
});
test('monitor config accepts only official HTTPS origins and nonempty markers', () => {
  const env = {
    ...production,
    ENABLE_SCHEDULER: 'true',
    NTOU_ENTRY_URL: 'https://ais.ntou.edu.tw/',
    NTOU_EXPECTED_MARKERS: '["Login"]',
  };
  assert.equal(nodeConfig(env).scheduler, true);
  for (const value of [
    'https://evil.example/',
    'https://ais.ntou.edu.tw.evil.example/',
    'http://ais.ntou.edu.tw/',
    'https://secret@ais.ntou.edu.tw/',
  ])
    assert.throws(() => nodeConfig({ ...env, NTOU_ENTRY_URL: value }));
  for (const markers of ['[]', '{}', '[1]', '[""]', 'invalid'])
    assert.throws(() => nodeConfig({ ...env, NTOU_EXPECTED_MARKERS: markers }));
});
