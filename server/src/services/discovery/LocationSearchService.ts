// ============================================
// LocationSearchService
// Handles manual area/city/PIN code autocomplete, explicit geocoding & reverse geocoding.
// - Explicit Geocoding & Reverse Geocoding: tries Google Geocoding if GOOGLE_MAPS_API_KEY
//   is configured & healthy; automatically falls back to OpenStreetMap Nominatim on
//   REQUEST_DENIED, OVER_QUERY_LIMIT, billing/config issues, or transient errors.
// - Autocomplete Suggestions: uses OSM-backed Photon (photon.komoot.io) and NEVER hits
//   public Nominatim for search-as-you-type autocomplete, respecting Nominatim's usage policy.
// - Caches lookups (15 min TTL) and rate-limits Nominatim requests (>= 1.1s apart).
// ============================================

import '../../config/env.js';
import type { DiscoveryLocation, LocationSuggestion } from '../../../../shared/types.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const geocodeCache = new Map<string, CacheEntry<DiscoveryLocation>>();
const reverseCache = new Map<string, CacheEntry<string>>();
const suggestCache = new Map<string, CacheEntry<LocationSuggestion[]>>();
const GEOCODE_TTL_MS = 15 * 60 * 1000;
const GOOGLE_DENIED_COOLDOWN_MS = 15 * 60 * 1000;
const NOMINATIM_MIN_INTERVAL_MS = 1100;

let googleGeocodeCooldownUntil = 0;
let googleGeocodeCooldownReason = '';
let lastNominatimCallAt = 0;
let nominatimQueue: Promise<void> = Promise.resolve();

export function getGoogleMapsApiKey(): string {
  return (process.env.GOOGLE_MAPS_API_KEY || '').trim();
}

export interface GeocodeProvider {
  suggest(query: string): Promise<LocationSuggestion[]>;
  geocode(query: string): Promise<DiscoveryLocation | null>;
  reverse(lat: number, lng: number): Promise<string>;
}

function getDiscoveryTimeoutMs(): number {
  const n = Number(process.env.DISCOVERY_API_TIMEOUT_MS);
  return Number.isFinite(n) && n >= 2000 && n <= 30000 ? n : 7000;
}

async function fetchJsonWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = getDiscoveryTimeoutMs()
): Promise<any> {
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

async function waitForNominatimSlot(): Promise<void> {
  const run = async () => {
    const now = Date.now();
    const waitMs = Math.max(0, NOMINATIM_MIN_INTERVAL_MS - (now - lastNominatimCallAt));
    if (waitMs > 0) {
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
    lastNominatimCallAt = Date.now();
  };
  nominatimQueue = nominatimQueue.then(run, run);
  return nominatimQueue;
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

/**
 * Search-as-you-type autocomplete using OSM-based Photon API (compliant with Nominatim policy).
 * Never calls public nominatim.openstreetmap.org for autocomplete.
 */
async function photonSuggest(query: string): Promise<LocationSuggestion[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  const params = new URLSearchParams({
    q: clean,
    limit: '5',
    lang: 'en',
  });

  // Bias gently toward India if query looks like a 6-digit Indian PIN code
  if (/^\d{6}$/.test(clean)) {
    params.set('lat', '20.5937');
    params.set('lon', '78.9629');
  }

  const data = await fetchJsonWithTimeout(`https://photon.komoot.io/api/?${params.toString()}`, {
    headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)' },
  });

  const features: any[] = Array.isArray(data?.features) ? data.features : [];
  const out: LocationSuggestion[] = [];
  const seen = new Set<string>();

  for (const f of features) {
    const coords = f?.geometry?.coordinates;
    const lng = Number(coords?.[0]);
    const lat = Number(coords?.[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const props = f?.properties || {};
    const name = props.name || props.street || props.district || props.locality;
    const city = props.city || props.town || props.county || props.state;
    const state = props.state;
    const pincode = props.postcode;
    const country = props.country;

    const parts = [name, city, state, pincode, country].filter(Boolean);
    const label = Array.from(new Set(parts.map(String))).join(', ');
    if (!label) continue;

    const dedupKey = `${label.toLowerCase()}-${lat.toFixed(3)}-${lng.toFixed(3)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({
      label,
      lat,
      lng,
      city: city ? String(city) : undefined,
      pincode: pincode ? String(pincode) : undefined,
      country: country ? String(country) : undefined,
    });
  }

  return out.slice(0, 5);
}

/**
 * Explicit single-submit geocoding via OpenStreetMap Nominatim (rate-limited, never autocomplete).
 */
async function nominatimGeocode(query: string): Promise<DiscoveryLocation | null> {
  const clean = query.trim();
  if (clean.length < 2) return null;

  await waitForNominatimSlot();

  const isPinCode = /^\d{6}$/.test(clean);
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    limit: '3',
    ...(isPinCode ? { postalcode: clean, countrycodes: 'in' } : { q: clean, countrycodes: 'in' }),
  });

  let results: any[] = await fetchJsonWithTimeout(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
    { headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)' } }
  );

  if ((!Array.isArray(results) || results.length === 0) && !isPinCode) {
    await waitForNominatimSlot();
    const globalParams = new URLSearchParams({
      format: 'jsonv2',
      addressdetails: '1',
      limit: '3',
      q: clean,
    });
    results = await fetchJsonWithTimeout(
      `https://nominatim.openstreetmap.org/search?${globalParams.toString()}`,
      { headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)' } }
    );
  }

  if (!Array.isArray(results) || results.length === 0) return null;
  const top = results[0];
  const lat = Number(top.lat);
  const lng = Number(top.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const meta = formatNominatimLabel(top);
  return {
    label: meta.label,
    lat,
    lng,
    source: 'manual',
    consentGranted: true,
    area: meta.area,
    city: meta.city,
    pincode: meta.pincode,
  };
}

async function nominatimReverse(lat: number, lng: number): Promise<string> {
  await waitForNominatimSlot();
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

function isGoogleGeocodeHealthy(): boolean {
  if (!getGoogleMapsApiKey()) return false;
  if (Date.now() < googleGeocodeCooldownUntil) return false;
  return true;
}

function recordGoogleGeocodeFailure(status: string, message?: string): void {
  const detail = message ? `${status}: ${message}` : status;
  if (status === 'REQUEST_DENIED' || status === 'OVER_QUERY_LIMIT') {
    googleGeocodeCooldownUntil = Date.now() + GOOGLE_DENIED_COOLDOWN_MS;
    googleGeocodeCooldownReason = detail;
  }
  console.warn(`[LocationSearch] Google Geocoding unavailable (${detail}). Falling back to OpenStreetMap.`);
}

async function googleGeocode(query: string, apiKey: string): Promise<DiscoveryLocation | null> {
  const params = new URLSearchParams({
    address: query.trim(),
    region: 'in',
    key: apiKey,
  });
  const data = await fetchJsonWithTimeout(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
  if (data.status !== 'OK' || !Array.isArray(data.results) || data.results.length === 0) {
    if (data.status && data.status !== 'ZERO_RESULTS') {
      recordGoogleGeocodeFailure(String(data.status), data.error_message);
    }
    return null;
  }

  const r = data.results[0];
  const lat = Number(r.geometry?.location?.lat);
  const lng = Number(r.geometry?.location?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const comps: any[] = r.address_components || [];
  const getComp = (t: string) => comps.find(c => Array.isArray(c.types) && c.types.includes(t))?.long_name;
  return {
    label: String(r.formatted_address || query.trim()),
    lat,
    lng,
    source: 'manual',
    consentGranted: true,
    area: getComp('sublocality_level_1') || getComp('sublocality') || getComp('neighborhood'),
    city: getComp('locality') || getComp('administrative_area_level_2'),
    pincode: getComp('postal_code'),
  };
}

async function googleReverse(lat: number, lng: number, apiKey: string): Promise<string | null> {
  const params = new URLSearchParams({
    latlng: `${lat},${lng}`,
    key: apiKey,
  });
  const data = await fetchJsonWithTimeout(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
  if (data.status === 'OK' && Array.isArray(data.results) && data.results[0]?.formatted_address) {
    return String(data.results[0].formatted_address);
  }
  if (data.status && data.status !== 'ZERO_RESULTS') {
    recordGoogleGeocodeFailure(String(data.status), data.error_message);
  }
  return null;
}

/**
 * Autocomplete location suggestions (compliant with Nominatim policy — never hits Nominatim).
 */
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

  let results: LocationSuggestion[] = [];
  try {
    results = await photonSuggest(clean);
  } catch (err: any) {
    console.warn(`[LocationSearch] Photon autocomplete failed: ${err?.message || 'error'}`);
  }

  if (results.length > 0) {
    suggestCache.set(cacheKey, { value: results, expiresAt: Date.now() + GEOCODE_TTL_MS });
  }
  return results;
}

/**
 * Geocode an explicit user-submitted area, city, or 6-digit PIN code.
 * Uses Google Geocoding when configured & healthy, automatically falling back to
 * OpenStreetMap Nominatim (and Photon) on REQUEST_DENIED or errors.
 */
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

  let loc: DiscoveryLocation | null = null;

  // 1. Optional Google Geocoding if key is configured and not in billing/config cooldown
  if (isGoogleGeocodeHealthy()) {
    try {
      loc = await googleGeocode(clean, getGoogleMapsApiKey());
    } catch (err: any) {
      recordGoogleGeocodeFailure('NETWORK_ERROR', err?.message);
    }
  }

  // 2. Fallback to OpenStreetMap Nominatim (single explicit lookup, rate-limited)
  if (!loc) {
    try {
      loc = await nominatimGeocode(clean);
    } catch (err: any) {
      console.warn(`[LocationSearch] Nominatim geocode fallback failed: ${err?.message || 'error'}`);
    }
  }

  // 3. Secondary fallback to OSM Photon if Nominatim was unavailable
  if (!loc) {
    try {
      const suggestions = await photonSuggest(clean);
      if (suggestions.length > 0) {
        const top = suggestions[0];
        loc = {
          label: top.label,
          lat: top.lat,
          lng: top.lng,
          source: 'manual',
          consentGranted: true,
          city: top.city,
          pincode: top.pincode,
        };
      }
    } catch {
      // Ignore secondary fallback failure
    }
  }

  if (loc) {
    geocodeCache.set(cacheKey, { value: loc, expiresAt: Date.now() + GEOCODE_TTL_MS });
  }

  return loc;
}

/**
 * Reverse geocode GPS coordinates to a readable locality label.
 * Uses Google Geocoding when healthy, automatically falling back to OpenStreetMap Nominatim.
 */
export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number,
  providerOverride?: GeocodeProvider
): Promise<string> {
  if (providerOverride) {
    return providerOverride.reverse(lat, lng);
  }

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let label: string | null = null;

  if (isGoogleGeocodeHealthy()) {
    try {
      label = await googleReverse(lat, lng, getGoogleMapsApiKey());
    } catch (err: any) {
      recordGoogleGeocodeFailure('NETWORK_ERROR', err?.message);
    }
  }

  if (!label) {
    try {
      label = await nominatimReverse(lat, lng);
    } catch {
      label = null;
    }
  }

  const finalLabel = label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  if (label) {
    reverseCache.set(cacheKey, { value: finalLabel, expiresAt: Date.now() + GEOCODE_TTL_MS });
  }
  return finalLabel;
}

export function getGeocodingHealthStatus() {
  return {
    googleConfigured: Boolean(getGoogleMapsApiKey()),
    googleGeocodingHealthy: isGoogleGeocodeHealthy(),
    googleCooldownReason: Date.now() < googleGeocodeCooldownUntil ? googleGeocodeCooldownReason : null,
    autocompleteProvider: 'photon_osm',
    fallbackGeocoder: 'openstreetmap_nominatim',
  };
}

export function resetGeocodingStateForTesting(): void {
  geocodeCache.clear();
  reverseCache.clear();
  suggestCache.clear();
  googleGeocodeCooldownUntil = 0;
  googleGeocodeCooldownReason = '';
}
