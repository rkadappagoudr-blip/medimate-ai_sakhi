// ============================================
// LocationPermissionService
// Enforces explicit user consent before accepting precise GPS coordinates.
// ============================================

import type { DiscoveryLocation } from '../../../../shared/types.js';

export interface LocationValidationResult {
  valid: boolean;
  error?: string;
}

export function validateLocationConsentAndCoords(input: {
  source: 'geolocation' | 'manual';
  consentGranted?: boolean;
  lat?: number;
  lng?: number;
  manualQuery?: string;
}): LocationValidationResult {
  if (input.source === 'geolocation') {
    if (input.consentGranted !== true) {
      return {
        valid: false,
        error: 'Device location cannot be accessed without explicit user consent. You may enter your area, city, or PIN code manually instead.',
      };
    }
    if (
      typeof input.lat !== 'number' ||
      typeof input.lng !== 'number' ||
      !Number.isFinite(input.lat) ||
      !Number.isFinite(input.lng) ||
      input.lat < -90 ||
      input.lat > 90 ||
      input.lng < -180 ||
      input.lng > 180
    ) {
      return {
        valid: false,
        error: 'Invalid device coordinates received. Please try again or enter your location manually.',
      };
    }
    return { valid: true };
  }

  const query = (input.manualQuery || '').trim();
  if (query.length < 2) {
    return {
      valid: false,
      error: 'Please enter a valid area, locality, city, or 6-digit PIN code.',
    };
  }
  return { valid: true };
}

export function sanitizeLocationForLogging(loc: DiscoveryLocation): string {
  // Avoid logging exact home street coordinates unnecessarily
  return `${loc.city || loc.area || loc.label} (${loc.source})`;
}
