/**
 * Pure parser for Google Maps / GBP links — shared by the public rank
 * checker (no-tenant funnel) and the tenant check-gbp endpoint so both
 * extract the same thing from a pasted link:
 *
 *   - /maps/place/<Name>/...  → the place name (encoded, + = space)
 *   - .../@lat,lng,...        → the search center (almost always present on
 *     a shared Google Maps place link)
 *   - ?q=<term>[@lat,lng]     → the query a user typed into Maps
 *
 * Short links (maps.app.goo.gl / share.google) and ?cid= links carry no
 * coordinates in the URL, so they are reported as unresolvable — never
 * guessed. Keeping this a pure function makes it unit-testable and keeps
 * the two surfaces consistent.
 */
export interface ParsedMapsUrl {
  name?: string;
  center?: { latitude: number; longitude: number };
  // 'no_url' is the caller-supplied fallback when no link was provided at all
  // (distinct from an unparseable link, which is 'invalid_url').
  kind: 'maps' | 'short_link' | 'cid_link' | 'invalid_url' | 'unsupported_host' | 'no_url';
}

export function parseMapsUrl(raw: string): ParsedMapsUrl {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { kind: 'invalid_url' };
  }
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'maps.app.goo.gl' || host === 'share.google') {
    return { kind: 'short_link' };
  }
  if (!/^(maps\.)?(google\.)?(com|co\.in|co\.uk|ca|au|de|fr)$/.test(host.replace(/^maps\./, ''))) {
    if (!host.endsWith('google.com') && !host.endsWith('google.') && !host.startsWith('maps.')) {
      return { kind: 'unsupported_host' };
    }
  }

  let name: string | undefined;
  let center: { latitude: number; longitude: number } | undefined;

  const pm = u.pathname.match(/^\/maps\/place\/([^/]+)/);
  if (pm) {
    name = decodeURIComponent(pm[1]).replace(/\+/g, ' ').trim() || undefined;
    const cm = u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (cm) center = { latitude: parseFloat(cm[1]), longitude: parseFloat(cm[2]) };
  }

  const q = u.searchParams.get('q');
  if (q) {
    if (!name) name = q.split('@')[0].replace(/\+/g, ' ').trim() || undefined;
    const qcm = q.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (!center && qcm) center = { latitude: parseFloat(qcm[1]), longitude: parseFloat(qcm[2]) };
  }

  if (u.searchParams.get('cid')) return { name, center, kind: 'cid_link' };
  return { name, center, kind: 'maps' };
}
