// ============================================
// RouteDistanceCalculator
// Calculates real road travel distance and travel time using:
// 1. Google Routes API (DRIVE, WALK, TWO_WHEELER) when GOOGLE_MAPS_API_KEY is set
// 2. OSRM Road Routing API (driving, foot) when no Google key is set
// Never presents straight-line Haversine distance as road driving distance.
// ============================================

import type { TravelMode } from '../../../../shared/types.js';
import { getGoogleMapsApiKey } from './LocationSearchService.js';

export interface RouteMetrics {
  distanceKm: number | null;
  durationMinutes: number | null;
  travelMode: TravelMode;
  distanceStatus: 'verified' | 'unavailable';
  routeSummary: string | null;
  directionsUrl: string;
}

export interface RoutingProvider {
  computeRoute(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    travelMode: TravelMode
  ): Promise<{ distanceMeters: number; durationSeconds: number; summary?: string } | null>;
}

function buildDirectionsUrl(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number },
  mode: TravelMode
): string {
  const gMode = mode === 'walking' ? 'walking' : mode === 'two_wheeler' ? 'two-wheeler' : 'driving';
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${dest.lat},${dest.lng}&travelmode=${gMode}`;
}

async function computeGoogleRoute(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number },
  travelMode: TravelMode,
  apiKey: string
): Promise<{ distanceMeters: number; durationSeconds: number; summary?: string } | null> {
  const googleTravelMode =
    travelMode === 'walking' ? 'WALK' : travelMode === 'two_wheeler' ? 'TWO_WHEELER' : 'DRIVE';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.description',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: dest.lat, longitude: dest.lng } } },
        travelMode: googleTravelMode,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const route = Array.isArray(data.routes) ? data.routes[0] : null;
    if (!route || typeof route.distanceMeters !== 'number') return null;
    const sec = parseInt(String(route.duration || '0s').replace('s', ''), 10);
    return {
      distanceMeters: route.distanceMeters,
      durationSeconds: Number.isFinite(sec) ? sec : 0,
      summary: route.description || undefined,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function computeOsrmRoute(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number },
  travelMode: TravelMode
): Promise<{ distanceMeters: number; durationSeconds: number; summary?: string } | null> {
  const profile = travelMode === 'walking' ? 'foot' : 'driving';
  const url = `https://router.project-osrm.org/route/v1/${profile}/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=false`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MediMateAI/1.0 (healthcare-routing)' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const route = Array.isArray(data.routes) ? data.routes[0] : null;
    if (!route || typeof route.distance !== 'number' || typeof route.duration !== 'number') return null;
    const modeLabel =
      travelMode === 'two_wheeler'
        ? 'Road route via OSRM (car road network; two-wheeler estimate)'
        : travelMode === 'walking'
        ? 'Walking route via OSRM'
        : 'Driving route via OSRM';
    return {
      distanceMeters: route.distance,
      durationSeconds: route.duration,
      summary: modeLabel,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function calculateRouteMetricsBatch(
  origin: { lat: number; lng: number },
  destinations: Array<{ id: string; lat: number; lng: number }>,
  travelMode: TravelMode,
  providerOverride?: RoutingProvider
): Promise<{
  metricsById: Map<string, RouteMetrics>;
  routingProvider: 'google_routes' | 'osrm';
}> {
  const googleKey = getGoogleMapsApiKey();
  const routingProvider: 'google_routes' | 'osrm' = googleKey ? 'google_routes' : 'osrm';
  const metricsById = new Map<string, RouteMetrics>();

  await Promise.all(
    destinations.map(async dest => {
      const directionsUrl = buildDirectionsUrl(origin, dest, travelMode);
      let raw: { distanceMeters: number; durationSeconds: number; summary?: string } | null = null;

      try {
        if (providerOverride) {
          raw = await providerOverride.computeRoute(origin, dest, travelMode);
        } else if (googleKey) {
          raw = await computeGoogleRoute(origin, dest, travelMode, googleKey);
        } else {
          raw = await computeOsrmRoute(origin, dest, travelMode);
        }
      } catch {
        raw = null;
      }

      if (raw && Number.isFinite(raw.distanceMeters) && Number.isFinite(raw.durationSeconds)) {
        metricsById.set(dest.id, {
          distanceKm: Math.round((raw.distanceMeters / 1000) * 10) / 10,
          durationMinutes: Math.max(1, Math.round(raw.durationSeconds / 60)),
          travelMode,
          distanceStatus: 'verified',
          routeSummary: raw.summary || null,
          directionsUrl,
        });
      } else {
        metricsById.set(dest.id, {
          distanceKm: null,
          durationMinutes: null,
          travelMode,
          distanceStatus: 'unavailable',
          routeSummary: 'Road routing temporarily unavailable; open Directions link for live map navigation.',
          directionsUrl,
        });
      }
    })
  );

  return { metricsById, routingProvider };
}
