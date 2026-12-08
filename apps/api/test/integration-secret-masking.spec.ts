import { maskIntegrationSecrets, maskBusinessRows } from '../src/common/utils/integration-secrets';

// Secret credential keys must never reach an API read boundary, but the
// non-secret markers the web UI keys off (accountId/locationId/googleEmail/scope) survive.
describe('integration secret masking', () => {
  const row = {
    id: 'integration-gbp-1',
    credentials: {
      accessToken: 'at-live',
      refreshToken: 'rt-live',
      locationId: 'loc-1',
      googleEmail: 'a@b.com',
      scope: 'mybusiness',
      apiKey: 'sk-x',
    },
  };

  it('redacts secret keys, keeps markers', () => {
    const m: any = maskIntegrationSecrets(row);
    expect(m.credentials.accessToken).toBe('<redacted>');
    expect(m.credentials.refreshToken).toBe('<redacted>');
    expect(m.credentials.apiKey).toBe('<redacted>');
    expect(m.credentials.locationId).toBe('loc-1');
    expect(m.credentials.googleEmail).toBe('a@b.com');
    expect(m.credentials.scope).toBe('mybusiness');
  });

  it('parses JSON-string credentials (JSON column storage)', () => {
    const m: any = maskIntegrationSecrets({ ...row, credentials: JSON.stringify(row.credentials) });
    expect(m.credentials.refreshToken).toBe('<redacted>');
    expect(m.credentials.locationId).toBe('loc-1');
  });

  it('leaves rows without credentials untouched', () => {
    expect(maskIntegrationSecrets({ id: 'x' })).toEqual({ id: 'x' });
  });

  it('masks nested integrations on business rows and arrays', () => {
    const biz = { id: 'b1', integrations: [row, { id: 'i2', credentials: { refreshToken: 'r' } }] };
    const out: any = maskBusinessRows(biz);
    expect(out.integrations[0].credentials.refreshToken).toBe('<redacted>');
    expect(out.integrations[1].credentials.refreshToken).toBe('<redacted>');
    const arr: any = maskBusinessRows([biz, { id: 'b2', integrations: [] }]);
    expect(arr[0].integrations[0].credentials.accessToken).toBe('<redacted>');
  });
});
