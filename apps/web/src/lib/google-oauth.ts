import { apiClient } from './api';

// Kick off the real "sign in with Google" flow for the owner's GBP.
// Backend returns the consent URL; we send the browser there. Google sends
// them back to returnTo with ?google=connected or ?google=failed&reason=….
export async function beginGoogleGbpConnect(returnTo: string, businessId?: string | null) {
  const res = await apiClient.post<any>('/api/auth/google/connect', { returnTo, businessId: businessId ?? undefined });
  // apiClient already unwraps response.data, so the URL arrives at the top
  // level — fall back to .data.url for safety if that ever changes.
  const url = res?.url ?? res?.data?.url;
  if (!url) throw new Error('Could not start the Google connection.');
  window.location.href = url;
}
