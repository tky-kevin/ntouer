import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCredentialVault } from './credentials.ts';
const bytes = new Uint8Array(32).fill(7).buffer;
function setup(available = false) {
  let value: any;
  const store = {
    read: async () => value,
    write: async (v: any) => {
      value = structuredClone(v);
    },
    remove: async () => {
      value = undefined;
    },
  };
  const device = {
    available: async () => available,
    create: async () => ({
      id: new Uint8Array([1]).buffer,
      bytes,
      enabled: true,
    }),
    unlock: async () => bytes,
  };
  return { store, device, vault: createCredentialVault(store, device) };
}
test('local fallback survives structured storage; ciphertext contains no plaintext and key is not exportable', async () => {
  const { vault, store } = setup();
  assert.equal(await vault.save('synthetic-user', 'synthetic-password'), 'local');
  const saved = await store.read();
  assert.equal(saved.key.extractable, false);
  assert.equal(new TextDecoder().decode(saved.encrypted).includes('synthetic'), false);
  assert.deepEqual(await vault.load(), {
    username: 'synthetic-user',
    password: 'synthetic-password',
  });
  const iv = saved.iv;
  await vault.save('synthetic-user', 'changed');
  assert.notDeepEqual((await store.read()).iv, iv);
  await vault.forget();
  assert.equal(await vault.load(), undefined);
});
test('device PRF stores no encryption key; every read needs successful device unlock', async () => {
  const { vault, store, device } = setup(true);
  assert.equal(await vault.save('user', 'secret'), 'device');
  assert.equal((await store.read()).key, undefined);
  assert.equal((await vault.load())?.password, 'secret');
  device.unlock = async () => {
    throw new DOMException('cancel', 'NotAllowedError');
  };
  await assert.rejects(vault.load());
  await assert.rejects(vault.save('user', 'new'));
  assert.equal(await vault.mode(), 'device');
});
test('cancelled enrollment never falls back; explicit unsupported PRF can use local encryption', async () => {
  const { vault, store, device } = setup(true);
  device.create = async () => {
    throw new DOMException('cancel', 'NotAllowedError');
  };
  await assert.rejects(vault.save('user', 'secret'));
  assert.equal(await store.read(), undefined);
  device.create = async () => {
    throw new DOMException('unsupported', 'NotSupportedError');
  };
  assert.equal(await vault.save('user', 'secret'), 'local');
});
test('tampered ciphertext fails closed', async () => {
  const { vault, store } = setup();
  await vault.save('user', 'secret');
  const record = await store.read();
  new Uint8Array(record.encrypted)[0] ^= 1;
  await store.write(record);
  await assert.rejects(vault.load());
});

for (const replace of [false, true]) {
  test(`device unlock cannot return credentials ${replace ? 'replaced' : 'removed'} during its prompt`, async () => {
    const { vault, store, device } = setup(true);
    await vault.save('synthetic', 'old');
    device.unlock = async () => {
      if (replace) {
        const changed = structuredClone(await store.read());
        changed.iv[0] ^= 1;
        await store.write(changed);
      } else await store.remove();
      return bytes;
    };
    await assert.rejects(vault.load(), /未覆寫資料/);
  });
}
