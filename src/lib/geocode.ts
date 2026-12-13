// Owner-side geocoding (D25): asks our own /api/geocode function (never Nominatim directly, so the CSP stays as is).
// The address is sent only to our function, with the owner's session token. Returns null when nothing was found
// or anything failed: the form then shows the manual latitude/longitude fields.
import { supabase } from './supabase';

export interface LatLng {
  lat: number;
  lng: number;
}

export async function geocodeAddress(address: string, city: string): Promise<LatLng | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const res = await fetch('/api/geocode', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ address, city }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { found?: boolean; lat?: unknown; lng?: unknown };
    if (body.found !== true || typeof body.lat !== 'number' || typeof body.lng !== 'number') return null;
    return { lat: body.lat, lng: body.lng };
  } catch {
    return null;
  }
}

/** Parses a typed coordinate ("25.76", "-80,19" is rejected: dot decimals only). Null when not a number in range. */
export function parseCoordinate(text: string, min: number, max: number): number | null {
  const s = text.trim();
  if (!/^-?\d{1,3}(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}
