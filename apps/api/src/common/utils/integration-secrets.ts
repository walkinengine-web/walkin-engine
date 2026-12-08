// Secret credential keys must never cross an API read boundary — the web UI
// only needs non-secret markers (accountId/locationId/googleEmail/scope).
// Service-internal reads (agent execution, token refresh) keep raw credentials.
export const SECRET_CREDENTIAL_KEYS = [
  'accessToken',
  'refreshToken',
  'access_token',
  'refresh_token',
  'apiKey',
  'apiSecret',
  'clientSecret',
  'client_secret',
  'secret',
  'password',
  'token',
];

export function maskIntegrationSecrets<T>(integration: T | null | undefined): T | null | undefined {
  if (!integration || typeof integration !== 'object') return integration;
  const anyI = integration as Record<string, any>;
  let credentials = anyI.credentials;
  if (typeof credentials === 'string') {
    try {
      credentials = JSON.parse(credentials);
    } catch {
      return integration; // opaque string whose shape we don't own — leave untouched
    }
  }
  if (!credentials || typeof credentials !== 'object') return integration;
  const out: Record<string, any> = { ...anyI, credentials: { ...credentials } };
  for (const key of SECRET_CREDENTIAL_KEYS) {
    if (out.credentials[key] != null) out.credentials[key] = '<redacted>';
  }
  return out as unknown as T;
}

/** Mask every nested integration on a business row (or array of rows). */
export function maskBusinessRows(business: any): any {
  const rows = Array.isArray(business) ? business : [business];
  const masked = rows.map((b: any) =>
    b && Array.isArray(b.integrations)
      ? { ...b, integrations: b.integrations.map(maskIntegrationSecrets) }
      : b,
  );
  return Array.isArray(business) ? masked : masked[0];
}
