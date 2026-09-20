import { readLocal, writeLocal, removeLocal } from './local-db.ts';
import { LocalDataConflictError } from './local-conflict.ts';

type Saved = {
  mode: 'device' | 'local';
  key?: CryptoKey;
  id?: ArrayBuffer;
  salt?: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  encrypted: ArrayBuffer;
};
type Credentials = { username: string; password: string };
type Device = {
  available(): Promise<boolean>;
  create(
    salt: Uint8Array<ArrayBuffer>,
  ): Promise<{ id: ArrayBuffer; bytes?: ArrayBuffer; enabled?: boolean }>;
  unlock(id: ArrayBuffer, salt: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
};
type VaultStore = {
  read(): Promise<Saved | undefined>;
  write(value: Saved): Promise<void>;
  remove(): Promise<void>;
};
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const aes = (bytes: ArrayBuffer) =>
  crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
const prfResult = (credential: PublicKeyCredential) =>
  (
    credential.getClientExtensionResults() as {
      prf?: { results?: { first: ArrayBuffer }; enabled?: boolean };
    }
  ).prf;

const webDevice: Device = {
  async available() {
    if (
      typeof PublicKeyCredential === 'undefined' ||
      !(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    )
      return false;
    const client = PublicKeyCredential as typeof PublicKeyCredential & {
      getClientCapabilities?: () => Promise<Record<string, boolean>>;
    };
    // Skip a platform prompt when the client explicitly says PRF is unavailable.
    return (
      !client.getClientCapabilities ||
      (await client.getClientCapabilities())['extension:prf'] === true
    );
  },
  async create(salt) {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: random(32),
        rp: { name: 'NTOUer 本機帳密' },
        user: { id: random(32), name: '本機使用者', displayName: 'NTOUer' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        attestation: 'none',
        extensions: {
          prf: { eval: { first: salt } },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    if (!credential) throw Error('已取消保存帳密');
    const prf = prfResult(credential);
    return {
      id: credential.rawId,
      bytes: prf?.results?.first,
      enabled: prf?.enabled,
    };
  },
  async unlock(id, salt) {
    const credential = (await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: 'public-key', id }],
        userVerification: 'required',
        extensions: {
          prf: { eval: { first: salt } },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    const bytes = credential && prfResult(credential)?.results?.first;
    if (!bytes) throw Error('裝置未解鎖，未讀取已保存的帳密');
    return bytes;
  },
};

// The vault is testable without a browser prompt; native runtimes can supply their own protection adapter.
export function createCredentialVault(store: VaultStore, device: Device) {
  async function keyFor(record: Saved) {
    return record.mode === 'device'
      ? aes(await device.unlock(record.id!, record.salt!))
      : record.key!;
  }
  return {
    async mode() {
      return (await store.read())?.mode;
    },
    async forget() {
      await store.remove();
    },
    async load(): Promise<Credentials | undefined> {
      const record = await store.read();
      if (!record) return;
      const key = await keyFor(record);
      const credentials: Credentials = JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, key, record.encrypted),
        ),
      );
      // A device prompt may outlive deletion in another page. Revalidate before
      // exposing decrypted credentials to the caller that can initiate login.
      const current = await store.read();
      const previousCiphertext = new Uint8Array(record.encrypted);
      if (
        !current ||
        current.iv.length !== record.iv.length ||
        current.iv.some((byte, index) => byte !== record.iv[index]) ||
        current.encrypted.byteLength !== record.encrypted.byteLength ||
        new Uint8Array(current.encrypted).some((byte, index) => byte !== previousCiphertext[index])
      )
        throw new LocalDataConflictError('changed');
      return credentials;
    },
    async save(username: string, password: string) {
      let record = await store.read(),
        key: CryptoKey | undefined;
      if (record) key = await keyFor(record);
      else {
        record = {
          mode: 'local',
          iv: random(12),
          encrypted: new ArrayBuffer(0),
        };
        if (await device.available()) {
          const salt = random(32);
          try {
            const created = await device.create(salt);
            if (created.bytes || created.enabled) {
              record = { ...record, mode: 'device', id: created.id, salt };
              key = created.bytes ? await aes(created.bytes) : await keyFor(record);
            }
          } catch (error) {
            if (!(error instanceof DOMException && error.name === 'NotSupportedError'))
              throw Error('裝置保護未完成；帳密未保存，仍可手動登入');
          }
        }
        if (record.mode === 'local') {
          key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
            'encrypt',
            'decrypt',
          ]);
          record.key = key;
        }
      }
      const iv = random(12);
      const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key!,
        new TextEncoder().encode(JSON.stringify({ username, password })),
      );
      await store.write({ ...record, iv, encrypted });
      return record.mode;
    },
  };
}
const vault = createCredentialVault(
  {
    read: () => readLocal<Saved>('credentials'),
    write: (value) => writeLocal('credentials', value),
    remove: () => removeLocal('credentials'),
  },
  webDevice,
);
export const credentialMode = vault.mode;
export const forgetCredentials = vault.forget;
export const loadCredentials = vault.load;
export const saveCredentials = vault.save;
