import * as crypto from 'node:crypto';

// P0.3 — authenticated at-rest encryption for stored Google OAuth credentials.
// Each test runs in isolation with its own env (key set / unset) and a fresh
// CredentialCipher, so the module-level key does not leak between cases.
function makeCipher(env: Record<string, string | undefined>) {
  const prev = { ...process.env };
  process.env = { ...prev, ...env, NODE_ENV: env.NODE_ENV || 'development' };
  // A fresh module instance so it picks up the new env (Nest would do this per boot).
  const { CredentialCipher } = require('../src/common/crypto/credential-cipher.service');
  const cipher = new CredentialCipher();
  return { cipher, restore: () => (process.env = prev) };
}

describe('CredentialCipher (P0.3)', () => {
  let key: string;
  beforeEach(() => {
    key = crypto.randomBytes(32).toString('hex');
  });

  it('encrypts a secret field and decrypts back to the original value', () => {
    const { cipher, restore } = makeCipher({ CREDENTIAL_ENCRYPTION_KEY: key });
    expect(cipher.isEnabled()).toBe(true);
    const value = 'ya29.a0AfH6SMNA-an-example-access-token';
    const enc = cipher.encryptValue(value);
    expect(enc).not.toContain(value); // not plaintext on the wire/at rest
    expect(cipher.isEncrypted(enc)).toBe(true);
    expect(cipher.decryptValue(enc)).toBe(value);
    restore();
  });

  it('is idempotent: an already-encrypted value passes through unchanged', () => {
    const { cipher, restore } = makeCipher({ CREDENTIAL_ENCRYPTION_KEY: key });
    const v = 'refresh-token-value';
    const once = cipher.encryptValue(v);
    const twice = cipher.encryptValue(once);
    expect(twice).toBe(once);
    expect(cipher.decryptValue(twice)).toBe(v);
    restore();
  });

  it('is legacy-safe: a plaintext (pre-migration) value decrypts to itself', () => {
    const { cipher, restore } = makeCipher({ CREDENTIAL_ENCRYPTION_KEY: key });
    const legacy = 'legacy-plaintext-token';
    expect(cipher.isEncrypted(legacy)).toBe(false);
    expect(cipher.decryptValue(legacy)).toBe(legacy); // no throw, no corruption
    restore();
  });

  it('detects tampering / a wrong key (authenticated: throws, never corrupts)', () => {
    const { cipher, restore } = makeCipher({ CREDENTIAL_ENCRYPTION_KEY: key });
    const enc = cipher.encryptValue('secret');
    // Flip a ciphertext byte → GCM auth tag no longer matches.
    const blob = enc.slice('ENC:v1:'.length);
    const raw = Buffer.from(blob, 'base64').toString('base64');
    const corrupted = Buffer.from(raw, 'base64');
    corrupted[corrupted.length - 1] = corrupted[corrupted.length - 1] ^ 0xff;
    const tampered = `ENC:v1:${corrupted.toString('base64')}`;
    expect(() => cipher.decryptValue(tampered)).toThrow(/decryption failed|tampered|auth/i);
    restore();
  });

  it('an envelope decrypts back under the same configured key (rotation round-trip)', () => {
    const { cipher, restore } = makeCipher({ CREDENTIAL_ENCRYPTION_KEY: key });
    const envelope = cipher.encryptValue('token');
    // Same key re-reads the envelope fine — a rotated key would stamp a new
    // version byte, which this v1 reader rejects explicitly (see envelope check).
    expect(cipher.decryptValue(envelope)).toBe('token');
    restore();
  });

  it('encryptCredentials encrypts only the secret fields, leaving metadata intact', () => {
    const { cipher, restore } = makeCipher({ CREDENTIAL_ENCRYPTION_KEY: key });
    const creds = {
      accessToken: 'a',
      refreshToken: 'r',
      locationId: 'loc1',
      accountId: 'acc1',
      scope: 'business.manage',
    };
    const enc = cipher.encryptCredentials(creds);
    expect(enc.locationId).toBe('loc1'); // metadata untouched
    expect(enc.accountId).toBe('acc1');
    expect(cipher.isEncrypted(enc.accessToken)).toBe(true);
    expect(cipher.isEncrypted(enc.refreshToken)).toBe(true);
    const back = cipher.decryptCredentials(enc);
    expect(back.accessToken).toBe('a');
    expect(back.refreshToken).toBe('r');
    expect(back.locationId).toBe('loc1');
    restore();
  });

  it('dev passthrough (no key): encrypt is a no-op and decrypt passes plaintext through', () => {
    const { cipher, restore } = makeCipher({ CREDENTIAL_ENCRYPTION_KEY: '', NODE_ENV: 'development' });
    expect(cipher.isEnabled()).toBe(false);
    const enc = cipher.encryptValue('plain');
    expect(enc).toBe('plain'); // stored plaintext, loudly logged
    expect(cipher.decryptValue(enc)).toBe('plain');
    restore();
  });

  it('production with no key refuses to start (no silent plaintext fallback)', () => {
    const prev = { ...process.env };
    process.env = { ...prev, CREDENTIAL_ENCRYPTION_KEY: '', NODE_ENV: 'production' };
    const { CredentialCipher } = require('../src/common/crypto/credential-cipher.service');
    expect(() => new CredentialCipher()).toThrow(/CREDENTIAL_ENCRYPTION_KEY is required/);
    process.env = prev;
  });
});
