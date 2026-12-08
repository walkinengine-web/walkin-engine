import * as crypto from 'node:crypto';

// P2.15 — a rotated Google access token must be persisted RE-ENCRYPTED, never
// left plaintext at rest after a token refresh. The Google token endpoint is
// mocked (a live refresh is GATED on B2's authorized client), so this tests the
// code path: refresh → persist via cipher.encryptCredentials → the DB row's
// accessToken is an ENC:v1 envelope that decrypts back to the rotated token.
jest.mock('axios', () => ({ post: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const axios: any = require('axios');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { GoogleBusinessLiveService } = require('../src/integrations/google-business-live.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { CredentialCipher } = require('../src/common/crypto/credential-cipher.service');

function makeCipher(): any {
  process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  process.env.NODE_ENV = 'development';
  return new CredentialCipher();
}

function makeService(cipher: any) {
  let persisted: any = null;
  const prisma: any = {
    client: {
      integration: {
        update: jest.fn(async (arg: any) => {
          persisted = arg; // Prisma passes a single {where, data} object
          return { id: 'int_1' };
        }),
      },
    },
  };
  const config: any = {
    get: (k: string, d = '') => (k === 'GOOGLE_CLIENT_ID' ? 'cid' : k === 'GOOGLE_CLIENT_SECRET' ? 'csec' : d),
  };
  return { svc: new GoogleBusinessLiveService(prisma, config, {}, cipher), persisted: () => persisted };
}

describe('GBP token refresh re-encrypts the rotated access token (P2.15)', () => {
  it('the live service persists a refreshed access token as an encrypted envelope', async () => {
    const cipher = makeCipher();
    const { svc, persisted } = makeService(cipher);
    axios.post.mockResolvedValueOnce({ data: { access_token: 'ROTATED_AT', refresh_token: 'R', expires_in: 3600 } });

    const returned = await svc.refreshAccessToken({ accessToken: 'OLD_AT', refreshToken: 'R', locationId: 'loc1' }, 'int_1');

    expect(returned).toBe('ROTATED_AT');
    const enc = persisted().data.credentials;
    expect((cipher as any).isEncrypted(enc.accessToken)).toBe(true); // not plaintext
    expect(String(enc.accessToken)).not.toContain('ROTATED_AT');
    expect((cipher as any).decryptCredentials(enc).accessToken).toBe('ROTATED_AT'); // round-trip
    expect(enc.locationId).toBe('loc1'); // metadata kept
  });

  it('an already-encrypted refresh token is re-persisted idempotently (no double-encrypt)', async () => {
    const cipher = makeCipher();
    const { svc, persisted } = makeService(cipher);
    const storedRefresh = (cipher as any).encryptValue('REFRESH_SECRET');
    axios.post.mockResolvedValueOnce({ data: { access_token: 'ROTATED_2', refresh_token: 'REFRESH_SECRET', expires_in: 3600 } });

    await svc.refreshAccessToken({ accessToken: 'OLD', refreshToken: storedRefresh, locationId: 'loc2' }, 'int_2');

    const enc = persisted().data.credentials;
    expect((cipher as any).decryptCredentials(enc).refreshToken).toBe('REFRESH_SECRET');
    expect((cipher as any).decryptCredentials(enc).accessToken).toBe('ROTATED_2');
  });

  it('on refresh failure it falls back to the stored (decrypted) token — no plaintext write', async () => {
    const cipher = makeCipher();
    const { svc, persisted } = makeService(cipher);
    axios.post.mockRejectedValueOnce(new Error('500'));

    const returned = await svc.refreshAccessToken({ accessToken: 'STORED_AT', refreshToken: 'R', locationId: 'loc1' }, 'int_1');

    expect(returned).toBe('STORED_AT'); // honest fallback, not a fabricated token
    expect(persisted()).toBeNull(); // nothing written on failure
  });
});
