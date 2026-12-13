// Geocoding with the public Nominatim service (OpenStreetMap).
// Usage policy: max 1 request per second, no autocomplete, attribution required.
// https://operations.osmfoundation.org/policies/nominatim/
// We only search when someone presses "Search", and we throttle to 1 request/second.

const GEOCODER = ((import.meta.env.VITE_GEOCODER_URL as string | undefined) || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');

export interface Place {
  label: string;
  lat: number;
  lng: number;
  bbox: [number, number, number, number] | null; // south, north, west, east
  city: string | null;
  region: string | null;
  postcode: string | null;
  countryCode: string | null;
}

let last = 0;
async function throttle() {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

interface NominatimResult {
  display_name: string;
  lat: string;
  lon: string;
  boundingbox?: [string, string, string, string];
  address?: Record<string, string>;
}

function toPlace(r: NominatimResult): Place {
  const a = r.address ?? {};
  return {
    label: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
    bbox: r.boundingbox ? (r.boundingbox.map(Number) as [number, number, number, number]) : null,
    city: a.city || a.town || a.village || a.municipality || a.suburb || a.county || null,
    region: a.state || a.region || a.province || null,
    postcode: a.postcode || null,
    countryCode: a.country_code ? a.country_code.toUpperCase() : null,
  };
}

export async function searchPlaces(query: string, language: string): Promise<Place[]> {
  const q = query.trim();
  if (!q) return [];
  await throttle();
  const params = new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '6', 'accept-language': language });
  const res = await fetch(`${GEOCODER}/search?${params}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Geocoder error ${res.status}`);
  return ((await res.json()) as NominatimResult[]).map(toPlace);
}

export async function reversePlace(lat: number, lng: number, language: string): Promise<Place | null> {
  await throttle();
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'jsonv2', addressdetails: '1', zoom: '14', 'accept-language': language });
  const res = await fetch(`${GEOCODER}/reverse?${params}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const data = (await res.json()) as NominatimResult & { error?: string };
  return data.error ? null : toPlace(data);
}

/** Great-circle distance in kilometres. */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export const TILE_URL = (import.meta.env.VITE_TILE_URL as string | undefined) || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION =
  (import.meta.env.VITE_TILE_ATTRIBUTION as string | undefined) ||
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
