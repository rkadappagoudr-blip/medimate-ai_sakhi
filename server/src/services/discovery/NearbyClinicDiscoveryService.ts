// ============================================
// NearbyClinicDiscoveryService
// Discovers real nearby healthcare facilities from:
// 1. MediMate Verified Provider Database (doctor_profiles)
// 2. Google Places API (New) when GOOGLE_MAPS_API_KEY is configured
// 3. OpenStreetMap Overpass API (no API key required)
// Never fabricates clinics, doctors, fees, or hours.
// ============================================

import { query } from '../../db/helpers.js';
import { getGoogleMapsApiKey } from './LocationSearchService.js';
import { classifyMedicalSpecialty } from './MedicalSpecialtyClassifier.js';

export interface RawClinicCandidate {
  id: string;
  name: string;
  facilityType: 'clinic' | 'hospital' | 'practice';
  doctorId?: string;
  doctorName: string | null;
  doctorCredentialsVerified: boolean;
  doctorExperienceYears?: number | null;
  doctorLicenseNumber?: string | null;
  specialization: string;
  matchedSpecialties: string[];
  address: string;
  city?: string;
  pincode?: string;
  lat: number;
  lng: number;
  phone: string | null;
  websiteUrl: string | null;
  bookingUrl: string | null;
  imageUrl: string | null;
  operatingHoursText: string | null;
  providerOpenNow?: boolean | null;
  consultationFee: number | null;
  bookingMode: 'medimate_live' | 'external_contact';
  providerSource: 'medimate_verified' | 'google_places' | 'openstreetmap';
  providerVerified: boolean;
  rating?: number | null;
  userRatingCount?: number | null;
  googleMapsUri?: string | null;
  // Optional overrides used when external directory provides verified slots/availability
  externalDoctorAvailable?: boolean | null;
  externalSlotsCount?: number | null;
}

export interface ExternalClinicDirectoryProvider {
  searchNearby(params: {
    lat: number;
    lng: number;
    radiusMeters: number;
    specialty: string;
    googleKeyword: string;
    osmTags: string[];
    allowGeneralFallback?: boolean;
    locationCity?: string;
    locationLabel?: string;
  }): Promise<RawClinicCandidate[]>;
}

function approxGeoDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function specialtyMatchesDoctor(requestedSpecialty: string, docSpecialty: string): boolean {
  const req = requestedSpecialty.toLowerCase();
  const doc = (docSpecialty || '').toLowerCase();
  if (!doc) return false;
  if (doc.includes(req) || req.includes(doc)) return true;
  if (req === 'general physician' && (doc.includes('general') || doc.includes('family') || doc.includes('internal'))) {
    return true;
  }
  return false;
}

function queryMediMateDatabaseClinics(
  lat: number,
  lng: number,
  specialty: string,
  options: {
    maxSearchRadiusKm?: number;
    locationCity?: string;
    locationPincode?: string;
    includeOnlineAvailable?: boolean;
    allowAnySpecialty?: boolean;
  } = {}
): RawClinicCandidate[] {
  const maxSearchRadiusKm = options.maxSearchRadiusKm ?? 30;
  const targetCity = (options.locationCity || '').trim().toLowerCase();
  const targetPincode = (options.locationPincode || '').trim();

  const rows = query(`
    SELECT
      u.id as user_id,
      u.full_name,
      u.phone,
      dp.specialization,
      dp.license_number,
      dp.clinic_name,
      dp.clinic_address,
      dp.experience,
      dp.consultation_fee,
      dp.is_verified,
      dp.available_for_online,
      dp.latitude,
      dp.longitude,
      dp.city,
      dp.pincode,
      dp.operating_hours,
      dp.booking_url
    FROM users u
    JOIN doctor_profiles dp ON dp.user_id = u.id
    WHERE dp.is_verified = 1
  `);

  const candidates: RawClinicCandidate[] = [];
  for (const r of rows) {
    if (typeof r.latitude !== 'number' || typeof r.longitude !== 'number') continue;
    const dist = approxGeoDistanceKm(lat, lng, r.latitude, r.longitude);
    const rowCity = String(r.city || '').toLowerCase();
    const rowAddr = String(r.clinic_address || '').toLowerCase();
    const cityMatches =
      Boolean(targetCity) && (rowCity.includes(targetCity) || targetCity.includes(rowCity) || rowAddr.includes(targetCity));
    const pincodeMatches = Boolean(targetPincode) && String(r.pincode || '').trim() === targetPincode;
    const onlineFallback = Boolean(options.includeOnlineAvailable && r.available_for_online);

    if (dist > maxSearchRadiusKm && !cityMatches && !pincodeMatches && !onlineFallback) continue;
    if (!options.allowAnySpecialty && !specialtyMatchesDoctor(specialty, r.specialization)) continue;

    candidates.push({
      id: `medimate-${r.user_id}`,
      name: r.clinic_name || `${r.full_name} Practice`,
      facilityType: 'practice',
      doctorId: r.user_id,
      doctorName: r.full_name,
      doctorCredentialsVerified: Boolean(r.is_verified),
      doctorExperienceYears: typeof r.experience === 'number' ? r.experience : null,
      doctorLicenseNumber: r.license_number || null,
      specialization: r.specialization,
      matchedSpecialties: [r.specialization],
      address: r.clinic_address || [r.city, r.pincode].filter(Boolean).join(', '),
      city: r.city || undefined,
      pincode: r.pincode || undefined,
      lat: r.latitude,
      lng: r.longitude,
      phone: r.phone || null,
      websiteUrl: null,
      bookingUrl: r.booking_url || null,
      imageUrl: null,
      operatingHoursText: r.operating_hours || null,
      consultationFee: typeof r.consultation_fee === 'number' ? r.consultation_fee : null,
      bookingMode: 'medimate_live',
      providerSource: 'medimate_verified',
      providerVerified: Boolean(r.is_verified),
    });
  }

  return candidates;
}

const GOOGLE_PLACES_FIELD_MASK =
  'places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.internationalPhoneNumber,places.regularOpeningHours,places.websiteUri,places.googleMapsUri,places.rating,places.userRatingCount,places.primaryType,places.types,places.photos';

function mapGooglePlaceToCandidate(
  p: any,
  requestedSpecialty: string
): RawClinicCandidate | null {
  const pLat = Number(p.location?.latitude);
  const pLng = Number(p.location?.longitude);
  const name = p.displayName?.text;
  if (!name || !Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;

  const photoName = Array.isArray(p.photos) && p.photos[0]?.name ? String(p.photos[0].name) : null;
  const types: string[] = Array.isArray(p.types) ? p.types : [];
  const facilityType: 'clinic' | 'hospital' | 'practice' = types.includes('hospital')
    ? 'hospital'
    : 'clinic';

  const weekdayDesc: string[] = Array.isArray(p.regularOpeningHours?.weekdayDescriptions)
    ? p.regularOpeningHours.weekdayDescriptions
    : [];

  return {
    id: `gplace-${p.id}`,
    name,
    facilityType,
    doctorName: null,
    doctorCredentialsVerified: false,
    specialization: requestedSpecialty,
    matchedSpecialties: [requestedSpecialty],
    address: p.formattedAddress || 'Address not listed',
    lat: pLat,
    lng: pLng,
    phone: p.nationalPhoneNumber || p.internationalPhoneNumber || null,
    websiteUrl: p.websiteUri || null,
    bookingUrl: p.websiteUri || p.googleMapsUri || null,
    imageUrl: photoName ? `/api/discovery/place-photo?name=${encodeURIComponent(photoName)}` : null,
    operatingHoursText: weekdayDesc.length > 0 ? weekdayDesc.join(' | ') : null,
    providerOpenNow:
      typeof p.regularOpeningHours?.openNow === 'boolean' ? p.regularOpeningHours.openNow : null,
    consultationFee: null,
    bookingMode: 'external_contact',
    providerSource: 'google_places',
    providerVerified: true,
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
    googleMapsUri: typeof p.googleMapsUri === 'string' ? p.googleMapsUri : null,
  };
}

async function searchGooglePlaces(params: {
  lat: number;
  lng: number;
  radiusMeters: number;
  specialty: string;
  googleKeyword: string;
  allowGeneralFallback?: boolean;
  locationLabel?: string;
}): Promise<RawClinicCandidate[]> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return [];

  const clampedRadius = Math.min(Math.max(params.radiusMeters, 1000), 50000);
  const textQuery = params.allowGeneralFallback
    ? params.locationLabel
      ? `hospital or medical clinic near ${params.locationLabel}`
      : 'hospital medical clinic'
    : params.googleKeyword;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9500);
  try {
    const requests: Array<Promise<any[]>> = [
      fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': GOOGLE_PLACES_FIELD_MASK,
        },
        body: JSON.stringify({
          textQuery,
          locationBias: {
            circle: {
              center: { latitude: params.lat, longitude: params.lng },
              radius: clampedRadius,
            },
          },
          maxResultCount: 20,
        }),
        signal: controller.signal,
      })
        .then(async res => (res.ok ? ((await res.json()) as any)?.places || [] : []))
        .catch(() => []),
    ];

    if (params.allowGeneralFallback || params.specialty === 'General Physician') {
      requests.push(
        fetch('https://places.googleapis.com/v1/places:searchNearby', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': GOOGLE_PLACES_FIELD_MASK,
          },
          body: JSON.stringify({
            includedTypes: ['hospital', 'medical_clinic', 'doctor', 'dental_clinic'],
            maxResultCount: 20,
            rankPreference: 'DISTANCE',
            locationRestriction: {
              circle: {
                center: { latitude: params.lat, longitude: params.lng },
                radius: clampedRadius,
              },
            },
          }),
          signal: controller.signal,
        })
          .then(async res => (res.ok ? ((await res.json()) as any)?.places || [] : []))
          .catch(() => [])
      );
    }

    const batches = await Promise.all(requests);
    const seenIds = new Set<string>();
    const results: RawClinicCandidate[] = [];

    for (const batch of batches) {
      if (!Array.isArray(batch)) continue;
      for (const p of batch) {
        const mapped = mapGooglePlaceToCandidate(p, params.specialty);
        if (!mapped || seenIds.has(mapped.id)) continue;
        seenIds.add(mapped.id);
        results.push(mapped);
      }
    }

    return results.slice(0, 20);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function inferOsmSpecialtyMatches(tags: Record<string, string>, requestedSpecialty: string): string[] {
  const hay = `${tags.name || ''} ${tags['healthcare:speciality'] || ''} ${tags.amenity || ''} ${tags.healthcare || ''}`.toLowerCase();
  const matches: string[] = [];

  if (/\b(dermatolog|skin)\b/i.test(hay)) matches.push('Dermatologist');
  if (/\b(dentist|dental)\b/i.test(hay)) matches.push('Dentist');
  if (/\b(ophthalmolog|eye|optometr|vision)\b/i.test(hay)) matches.push('Ophthalmologist');
  if (/\b(cardiolog|heart)\b/i.test(hay)) matches.push('Cardiologist');
  if (/\b(orthop|bone|joint|spine)\b/i.test(hay)) matches.push('Orthopedic Specialist');
  if (/\b(ent|otolaryngol|ear|nose|throat)\b/i.test(hay)) matches.push('ENT Specialist');
  if (/\b(psychiatr|psycholog|mental)\b/i.test(hay)) matches.push('Mental Health Professional');
  if (/\b(pediatric|paediatric|child)\b/i.test(hay)) matches.push('Pediatrician');
  if (/\b(gynaecolog|gynecolog|maternity)\b/i.test(hay)) matches.push('Gynecologist');
  if (/\b(gastro|digestive)\b/i.test(hay)) matches.push('Gastroenterologist');
  if (/\b(general|hospital|clinic|medical\s+centre|medical\s+center|polyclinic|doctors|nursing\s+home)\b/i.test(hay)) {
    matches.push('General Physician');
  }

  if (matches.length === 0) {
    matches.push('General Care / Multi-Specialty');
  }

  // Filter strictly for narrow specialist requests if the OSM entry clearly belongs ONLY to another narrow specialty
  if (
    requestedSpecialty === 'Dentist' &&
    !matches.includes('Dentist') &&
    !hay.includes('hospital')
  ) {
    return matches;
  }
  return matches;
}

function isOsmFacilitySuitable(tags: Record<string, string>, requestedSpecialty: string): boolean {
  const inferred = inferOsmSpecialtyMatches(tags, requestedSpecialty);
  if (inferred.includes(requestedSpecialty)) return true;

  const hay = `${tags.name || ''} ${tags['healthcare:speciality'] || ''} ${tags.amenity || ''} ${tags.healthcare || ''}`.toLowerCase();
  // Exclude clearly unrelated narrow clinics (e.g. a Dental clinic when user wants Dermatologist)
  const narrowSpecialtyRegex: Record<string, RegExp> = {
    Dentist: /\b(dental|dentist)\b/i,
    Ophthalmologist: /\b(eye|ophthalm|optical)\b/i,
    Dermatologist: /\b(skin|dermat)\b/i,
    Cardiologist: /\b(heart|cardiac|cardio)\b/i,
  };
  for (const [spec, rx] of Object.entries(narrowSpecialtyRegex)) {
    if (spec !== requestedSpecialty && rx.test(hay) && !/\b(hospital|multi[- ]?special|polyclinic)\b/i.test(hay)) {
      return false;
    }
  }

  // General hospitals / polyclinics / clinics can serve as general/multi-specialty options
  if (requestedSpecialty === 'General Physician') {
    return true;
  }
  return /\b(hospital|multi[- ]?special|polyclinic)\b/i.test(hay) || tags.amenity === 'hospital';
}

async function searchNominatimHealthcareFallback(params: {
  lat: number;
  lng: number;
  radiusMeters: number;
  specialty: string;
}): Promise<RawClinicCandidate[]> {
  const latDelta = Math.min(0.45, Math.max(0.05, params.radiusMeters / 111000));
  const cosLat = Math.max(0.2, Math.cos((params.lat * Math.PI) / 180));
  const lngDelta = latDelta / cosLat;
  const viewbox = `${(params.lng - lngDelta).toFixed(4)},${(params.lat + latDelta).toFixed(4)},${(
    params.lng + lngDelta
  ).toFixed(4)},${(params.lat - latDelta).toFixed(4)}`;

  const terms =
    params.specialty && params.specialty !== 'General Physician'
      ? [params.specialty, 'hospital']
      : ['hospital', 'clinic'];

  const seen = new Set<string>();
  const out: RawClinicCandidate[] = [];

  for (let idx = 0; idx < terms.length; idx++) {
    const term = terms[idx];
    if (idx > 0) {
      // Respect Nominatim public usage policy (max 1 request/second)
      await new Promise(resolve => setTimeout(resolve, 1100));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        term
      )}&viewbox=${viewbox}&bounded=1&limit=10&addressdetails=1`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)' },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const items: any[] = await res.json();
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const iLat = Number(item.lat);
        const iLng = Number(item.lon);
        if (!Number.isFinite(iLat) || !Number.isFinite(iLng)) continue;
        const rawName = String(item.name || item.display_name?.split(',')[0] || '').trim();
        if (!rawName) continue;
        const dedup = `${rawName.toLowerCase()}-${iLat.toFixed(3)}-${iLng.toFixed(3)}`;
        if (seen.has(dedup)) continue;
        seen.add(dedup);

        const facilityType: 'clinic' | 'hospital' | 'practice' =
          item.type === 'hospital' || /\bhospital\b/i.test(rawName) ? 'hospital' : 'clinic';

        out.push({
          id: `osm-nom-${item.place_id || dedup}`,
          name: rawName,
          facilityType,
          doctorName: null,
          doctorCredentialsVerified: false,
          specialization: params.specialty,
          matchedSpecialties: [params.specialty],
          address: String(item.display_name || 'Address from OpenStreetMap'),
          city: item.address?.city || item.address?.town || item.address?.state_district,
          pincode: item.address?.postcode,
          lat: iLat,
          lng: iLng,
          phone: null,
          websiteUrl: null,
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: null,
          consultationFee: null,
          bookingMode: 'external_contact',
          providerSource: 'openstreetmap',
          providerVerified: false,
          googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${iLat},${iLng}`,
        });
      }
      if (out.length >= 12) break;
    } catch {
      // Ignore individual term timeout
    } finally {
      clearTimeout(timer);
    }
  }
  return out.slice(0, 15);
}

async function searchOpenStreetMapClinics(params: {
  lat: number;
  lng: number;
  radiusMeters: number;
  specialty: string;
  allowGeneralFallback?: boolean;
}): Promise<RawClinicCandidate[]> {
  const r = Math.min(params.radiusMeters, 50000);
  const overpassQuery = `
    [out:json][timeout:10];
    (
      node["amenity"~"^(clinic|hospital|doctors|dentist)$"](around:${r},${params.lat},${params.lng});
      way["amenity"~"^(clinic|hospital|doctors|dentist)$"](around:${r},${params.lat},${params.lng});
      node["healthcare"~"^(clinic|doctor|hospital|dentist|centre)$"](around:${r},${params.lat},${params.lng});
      way["healthcare"~"^(clinic|doctor|hospital|dentist|centre)$"](around:${r},${params.lat},${params.lng});
    );
    out center 40;
  `;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  ];

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'MediMateAI/1.0 (healthcare-discovery)',
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const data: any = await res.json();
      const elements: any[] = Array.isArray(data.elements) ? data.elements : [];

      const seenNames = new Set<string>();
      const out: RawClinicCandidate[] = [];

      for (const el of elements) {
        const tags: Record<string, string> = el.tags || {};
        const name = (tags.name || '').trim();
        if (!name) continue;
        if (!params.allowGeneralFallback && !isOsmFacilitySuitable(tags, params.specialty)) continue;

        const elLat = typeof el.lat === 'number' ? el.lat : Number(el.center?.lat);
        const elLng = typeof el.lon === 'number' ? el.lon : Number(el.center?.lon);
        if (!Number.isFinite(elLat) || !Number.isFinite(elLng)) continue;

        const dedupKey = `${name.toLowerCase()}-${elLat.toFixed(3)}-${elLng.toFixed(3)}`;
        if (seenNames.has(dedupKey)) continue;
        seenNames.add(dedupKey);

        const addressParts = [
          tags['addr:housenumber'],
          tags['addr:street'],
          tags['addr:suburb'] || tags['addr:neighbourhood'],
          tags['addr:city'] || tags['addr:town'],
          tags['addr:postcode'],
        ].filter(Boolean);

        const address =
          tags['addr:full'] ||
          (addressParts.length > 0 ? addressParts.join(', ') : 'Address not listed in OpenStreetMap');

        const phone = tags.phone || tags['contact:phone'] || tags['contact:mobile'] || null;
        const website = tags.website || tags['contact:website'] || null;
        const matchedSpecialties = inferOsmSpecialtyMatches(tags, params.specialty);
        const facilityType: 'clinic' | 'hospital' | 'practice' =
          tags.amenity === 'hospital' || tags.healthcare === 'hospital'
            ? 'hospital'
            : tags.amenity === 'doctors' || tags.healthcare === 'doctor'
            ? 'practice'
            : 'clinic';

        out.push({
          id: `osm-${el.type}-${el.id}`,
          name,
          facilityType,
          doctorName: tags['doctor:name'] || null,
          doctorCredentialsVerified: false,
          specialization: matchedSpecialties.includes(params.specialty)
            ? params.specialty
            : matchedSpecialties[0] || params.specialty,
          matchedSpecialties,
          address,
          city: tags['addr:city'] || undefined,
          pincode: tags['addr:postcode'] || undefined,
          lat: elLat,
          lng: elLng,
          phone,
          websiteUrl: website,
          bookingUrl: website,
          imageUrl: null,
          operatingHoursText: tags.opening_hours || null,
          consultationFee: null,
          bookingMode: 'external_contact',
          providerSource: 'openstreetmap',
          providerVerified: false,
          googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${name} ${address !== 'Address not listed in OpenStreetMap' ? address : ''}`
          )}`,
        });
      }

      if (out.length > 0) {
        return out.slice(0, 18);
      }
    } catch {
      // Try next Overpass mirror
    } finally {
      clearTimeout(timer);
    }
  }

  return searchNominatimHealthcareFallback(params);
}

function mergeClinicCandidates(
  internalCandidates: RawClinicCandidate[],
  externalCandidates: RawClinicCandidate[]
): RawClinicCandidate[] {
  const merged: RawClinicCandidate[] = [...internalCandidates];
  for (const ext of externalCandidates) {
    const duplicate = merged.some(
      m =>
        m.name.toLowerCase() === ext.name.toLowerCase() &&
        approxGeoDistanceKm(m.lat, m.lng, ext.lat, ext.lng) < 0.25
    );
    if (!duplicate) {
      merged.push(ext);
    }
  }
  return merged;
}

export async function discoverNearbyClinics(params: {
  lat: number;
  lng: number;
  specialty: string;
  radiusMeters?: number;
  locationCity?: string;
  locationPincode?: string;
  locationLabel?: string;
  externalProviderOverride?: ExternalClinicDirectoryProvider;
  includeInternalDb?: boolean;
}): Promise<{
  candidates: RawClinicCandidate[];
  placesProvider: 'google_places' | 'openstreetmap';
  warnings: string[];
  searchedRadiusMeters: number;
  expandedSearch: boolean;
  fallbackUsed: boolean;
}> {
  const initialRadius = params.radiusMeters ?? 6000;
  const warnings: string[] = [];
  const cls = classifyMedicalSpecialty('', params.specialty);
  const googleKey = getGoogleMapsApiKey();
  const placesProvider: 'google_places' | 'openstreetmap' = googleKey ? 'google_places' : 'openstreetmap';

  const runSearchPass = async (
    radiusMeters: number,
    options: { allowGeneralFallback?: boolean; allowAnySpecialty?: boolean } = {}
  ): Promise<RawClinicCandidate[]> => {
    const internalMaxKm = Math.max(10, Math.round(radiusMeters / 1000));
    const internalCandidates =
      params.includeInternalDb === false
        ? []
        : queryMediMateDatabaseClinics(params.lat, params.lng, cls.specialty, {
            maxSearchRadiusKm: internalMaxKm,
            locationCity: params.locationCity,
            locationPincode: params.locationPincode,
            includeOnlineAvailable: false,
            allowAnySpecialty: options.allowAnySpecialty,
          });

    let externalCandidates: RawClinicCandidate[] = [];
    try {
      if (params.externalProviderOverride) {
        externalCandidates = await params.externalProviderOverride.searchNearby({
          lat: params.lat,
          lng: params.lng,
          radiusMeters,
          specialty: cls.specialty,
          googleKeyword: cls.googleSearchKeyword,
          osmTags: cls.osmSearchTags,
          allowGeneralFallback: options.allowGeneralFallback,
          locationCity: params.locationCity,
          locationLabel: params.locationLabel,
        });
      } else if (googleKey) {
        externalCandidates = await searchGooglePlaces({
          lat: params.lat,
          lng: params.lng,
          radiusMeters,
          specialty: cls.specialty,
          googleKeyword: cls.googleSearchKeyword,
          allowGeneralFallback: options.allowGeneralFallback,
          locationLabel: params.locationLabel,
        });
        if (externalCandidates.length === 0) {
          externalCandidates = await searchOpenStreetMapClinics({
            lat: params.lat,
            lng: params.lng,
            radiusMeters,
            specialty: cls.specialty,
            allowGeneralFallback: options.allowGeneralFallback,
          });
        }
      } else {
        externalCandidates = await searchOpenStreetMapClinics({
          lat: params.lat,
          lng: params.lng,
          radiusMeters,
          specialty: cls.specialty,
          allowGeneralFallback: options.allowGeneralFallback,
        });
      }
    } catch {
      if (!warnings.includes('External clinic directory could not be reached right now.')) {
        warnings.push('External clinic directory could not be reached right now.');
      }
    }

    return mergeClinicCandidates(internalCandidates, externalCandidates);
  };

  // Stage 1: Initial nearby specialty search
  let searchedRadiusMeters = initialRadius;
  let expandedSearch = false;
  let fallbackUsed = false;
  let merged = await runSearchPass(initialRadius);

  // Stage 2: Automatically extend search distance if nothing found nearby
  if (merged.length === 0) {
    const expansionRadii = [15000, 30000, 50000].filter(r => r > initialRadius);
    for (const nextRadius of expansionRadii) {
      const nextMerged = await runSearchPass(nextRadius);
      searchedRadiusMeters = nextRadius;
      if (nextMerged.length > 0) {
        merged = nextMerged;
        expandedSearch = true;
        warnings.push(
          `No ${cls.specialty} clinics were found within ${Math.round(initialRadius / 1000)} km. Extended search distance to ${Math.round(nextRadius / 1000)} km.`
        );
        break;
      }
    }
  }

  // Stage 3: Broaden to actual-location general hospitals/clinics within radius (never leak distant seeded cities)
  if (merged.length === 0) {
    const fallbackRadius = Math.max(searchedRadiusMeters, 50000);
    const fallbackMerged = await runSearchPass(fallbackRadius, {
      allowGeneralFallback: true,
      allowAnySpecialty: true,
    });
    if (fallbackMerged.length > 0) {
      merged = fallbackMerged;
      searchedRadiusMeters = fallbackRadius;
      expandedSearch = true;
      fallbackUsed = true;
      warnings.push(
        `No dedicated ${cls.specialty} clinics were found within ${Math.round(fallbackRadius / 1000)} km. Showing available hospitals/clinics near ${
          params.locationLabel || params.locationCity || 'your location'
        }.`
      );
    }
  }

  return {
    candidates: merged,
    placesProvider,
    warnings,
    searchedRadiusMeters,
    expandedSearch,
    fallbackUsed,
  };
}
