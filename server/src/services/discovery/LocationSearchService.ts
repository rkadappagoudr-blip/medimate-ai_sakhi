// ============================================
// LocationSearchService
// Handles manual area/city/PIN code autocomplete, geocoding & reverse geocoding.
// Uses Google Geocoding/Places if GOOGLE_MAPS_API_KEY is configured,
// otherwise OpenStreetMap Nominatim (zero external key required).
// Caches ONLY static geocoding lookups (never live clinic hours/slots).
// ============================================

import '../../config/env.js';
import type { DiscoveryLocation, LocationSuggestion } from '../../../../shared/types.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const geocodeCache = new Map<string, CacheEntry<DiscoveryLocation>>();
const suggestCache = new Map<string, CacheEntry<LocationSuggestion[]>>();
const GEOCODE_TTL_MS = 15 * 60 * 1000;

export function getGoogleMapsApiKey(): string {
  return (process.env.GOOGLE_MAPS_API_KEY || '').trim();
}

export interface GeocodeProvider {
  suggest(query: string): Promise<LocationSuggestion[]>;
  geocode(query: string): Promise<DiscoveryLocation | null>;
  reverse(lat: number, lng: number): Promise<string>;
}

async function fetchJsonWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 7000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function formatNominatimLabel(item: any): { label: string; city?: string; pincode?: string; area?: string } {
  const addr = item.address || {};
  const area = addr.suburb || addr.neighbourhood || addr.road || addr.village || addr.town;
  const city = addr.city || addr.town || addr.state_district || addr.county || addr.state;
  const pincode = addr.postcode;
  const parts = [area, city, addr.state, pincode].filter(Boolean);
  const label = parts.length > 0 ? Array.from(new Set(parts)).join(', ') : String(item.display_name || '');
  return { label, city, pincode, area };
}

async function nominatimSuggest(query: string): Promise<LocationSuggestion[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  const isPinCode = /^\d{6}$/.test(clean);
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
    ...(isPinCode ? { postalcode: clean, countrycodes: 'in' } : { q: clean, countrycodes: 'in' }),
  });

  let results: any[] = await fetchJsonWithTimeout(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
    { headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)' } }
  );

  // Fallback global search if India-scoped returned empty and not a 6-digit Indian PIN
  if ((!Array.isArray(results) || results.length === 0) && !isPinCode) {
    const globalParams = new URLSearchParams({
      format: 'jsonv2',
      addressdetails: '1',
      limit: '5',
      q: clean,
    });
    results = await fetchJsonWithTimeout(
      `https://nominatim.openstreetmap.org/search?${globalParams.toString()}`,
      { headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)' } }
    );
  }

  if (!Array.isArray(results)) return [];
  return results
    .map(item => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const meta = formatNominatimLabel(item);
      return {
        label: meta.label,
        lat,
        lng,
        city: meta.city,
        pincode: meta.pincode,
        country: item.address?.country,
      } as LocationSuggestion;
    })
    .filter((x): x is LocationSuggestion => Boolean(x));
}

async function googleSuggest(query: string, apiKey: string): Promise<LocationSuggestion[]> {
  const params = new URLSearchParams({
    address: query.trim(),
    region: 'in',
    key: apiKey,
  });
  const data = await fetchJsonWithTimeout(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
  if (data.status !== 'OK' || !Array.isArray(data.results)) return [];

  return data.results.slice(0, 5).map((r: any) => {
    const comps: any[] = r.address_components || [];
    const getComp = (t: string) => comps.find(c => Array.isArray(c.types) && c.types.includes(t))?.long_name;
    return {
      label: r.formatted_address,
      lat: Number(r.geometry?.location?.lat),
      lng: Number(r.geometry?.location?.lng),
      city: getComp('locality') || getComp('administrative_area_level_2'),
      pincode: getComp('postal_code'),
      country: getComp('country'),
    };
  });
}

async function nominatimReverse(lat: number, lng: number): Promise<string> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lng),
    addressdetails: '1',
  });
  const item = await fetchJsonWithTimeout(
    `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
    { headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)' } }
  );
  if (!item || item.error) {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }
  return formatNominatimLabel(item).label;
}

async function googleReverse(lat: number, lng: number, apiKey: string): Promise<string> {
  const params = new URLSearchParams({
    latlng: `${lat},${lng}`,
    key: apiKey,
  });
  const data = await fetchJsonWithTimeout(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
  if (data.status === 'OK' && Array.isArray(data.results) && data.results[0]?.formatted_address) {
    return data.results[0].formatted_address;
  }
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export async function suggestLocations(
  query: string,
  providerOverride?: GeocodeProvider
): Promise<LocationSuggestion[]> {
  const clean = (query || '').trim();
  if (clean.length < 2) return [];

  if (providerOverride) {
    return providerOverride.suggest(clean);
  }

  const cacheKey = clean.toLowerCase();
  const cached = suggestCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const googleKey = getGoogleMapsApiKey();
  const results = googleKey ? await googleSuggest(clean, googleKey) : await nominatimSuggest(clean);
  suggestCache.set(cacheKey, { value: results, expiresAt: Date.now() + GEOCODE_TTL_MS });
  return results;
}

export async function geocodeManualLocation(
  query: string,
  providerOverride?: GeocodeProvider
): Promise<DiscoveryLocation | null> {
  const clean = (query || '').trim();
  if (clean.length < 2) return null;

  if (providerOverride) {
    return providerOverride.geocode(clean);
  }

  const cacheKey = clean.toLowerCase();
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const suggestions = await suggestLocations(clean);
    if (suggestions.length === 0) return null;

    const top = suggestions[0];
    const loc: DiscoveryLocation = {
      label: top.label,
      lat: top.lat,
      lng: top.lng,
      source: 'manual',
      consentGranted: true,
      city: top.city,
      pincode: top.pincode,
    };
    geocodeCache.set(cacheKey, { value: loc, expiresAt: Date.now() + GEOCODE_TTL_MS });
    return loc;
  } catch {
    return null;
  }
}

export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number,
  providerOverride?: GeocodeProvider
): Promise<string> {
  if (providerOverride) {
    return providerOverride.reverse(lat, lng);
  }
  try {
    const googleKey = getGoogleMapsApiKey();
    return googleKey ? await googleReverse(lat, lng, googleKey) : await nominatimReverse(lat, lng);
  } catch {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }
}
