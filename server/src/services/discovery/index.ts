// ============================================
// Sakhi Smart Doctor Finder Orchestrator
// Coordinates requirement analysis, emergency screening, location acquisition,
// nearby clinic discovery, live availability, road routing, fee assessment,
// three-way comparison recommendations, and appointment booking.
// ============================================

import type {
  DiscoveredClinic,
  DiscoveryLocation,
  DiscoverySearchResult,
  TravelMode,
} from '../../../../shared/types.js';
import { checkEmergencySymptoms } from './EmergencySymptomChecker.js';
import { classifyMedicalSpecialty } from './MedicalSpecialtyClassifier.js';
import { validateLocationConsentAndCoords } from './LocationPermissionService.js';
import {
  geocodeManualLocation,
  reverseGeocodeCoordinates,
  type GeocodeProvider,
} from './LocationSearchService.js';
import {
  discoverNearbyClinics,
  type ExternalClinicDirectoryProvider,
} from './NearbyClinicDiscoveryService.js';
import { enrichDoctorInformation } from './DoctorInformationService.js';
import { evaluateClinicAvailability } from './ClinicAvailabilityService.js';
import { calculateRouteMetricsBatch, type RoutingProvider } from './RouteDistanceCalculator.js';
import { assessConsultationFee } from './ConsultationFeeService.js';
import { buildClinicRecommendations } from './ClinicRecommendationEngine.js';

export * from './EmergencySymptomChecker.js';
export * from './MedicalSpecialtyClassifier.js';
export * from './PatientRequirementAnalyzer.js';
export * from './LocationPermissionService.js';
export * from './LocationSearchService.js';
export * from './NearbyClinicDiscoveryService.js';
export * from './DoctorInformationService.js';
export * from './ClinicAvailabilityService.js';
export * from './RouteDistanceCalculator.js';
export * from './ConsultationFeeService.js';
export * from './ClinicRecommendationEngine.js';
export * from './AppointmentBookingService.js';

export interface SmartDiscoverySearchInput {
  symptoms?: string;
  specialty?: string;
  locationSource: 'geolocation' | 'manual';
  consentGranted?: boolean;
  lat?: number;
  lng?: number;
  manualQuery?: string;
  travelMode?: TravelMode;
  radiusMeters?: number;
  now?: Date;
  // Optional provider overrides for deterministic integration testing
  geocodeProviderOverride?: GeocodeProvider;
  externalDirectoryOverride?: ExternalClinicDirectoryProvider;
  routingProviderOverride?: RoutingProvider;
  includeInternalDb?: boolean;
}

export interface SmartDiscoverySearchOutcome {
  ok: boolean;
  error?: string;
  errorCode?: string;
  emergency?: { isEmergency: boolean; message: string };
  result?: DiscoverySearchResult;
}

export async function runSmartClinicDiscovery(
  input: SmartDiscoverySearchInput
): Promise<SmartDiscoverySearchOutcome> {
  // 1. Emergency Check FIRST before any clinic discovery
  if (input.symptoms) {
    const emergency = checkEmergencySymptoms(input.symptoms);
    if (emergency.isEmergency) {
      return {
        ok: false,
        errorCode: 'EMERGENCY_DETECTED',
        error: emergency.message,
        emergency: { isEmergency: true, message: emergency.message },
      };
    }
  }

  // 2. Validate Location Consent & Inputs
  const locValidation = validateLocationConsentAndCoords({
    source: input.locationSource,
    consentGranted: input.consentGranted,
    lat: input.lat,
    lng: input.lng,
    manualQuery: input.manualQuery,
  });
  if (!locValidation.valid) {
    return {
      ok: false,
      errorCode: 'INVALID_LOCATION_OR_CONSENT',
      error: locValidation.error,
    };
  }

  // 3. Resolve DiscoveryLocation
  let resolvedLocation: DiscoveryLocation;
  if (input.locationSource === 'geolocation') {
    const lat = input.lat!;
    const lng = input.lng!;
    const label = await reverseGeocodeCoordinates(lat, lng, input.geocodeProviderOverride);
    resolvedLocation = {
      label,
      lat,
      lng,
      source: 'geolocation',
      consentGranted: true,
    };
  } else {
    const geocoded = await geocodeManualLocation(
      input.manualQuery!,
      input.geocodeProviderOverride
    );
    if (!geocoded) {
      return {
        ok: false,
        errorCode: 'LOCATION_NOT_FOUND',
        error: `Could not find location "${input.manualQuery}". Please enter a valid locality, city, or 6-digit PIN code.`,
      };
    }
    resolvedLocation = geocoded;
  }

  // 4. Classify Medical Specialty
  const specialtyInfo = classifyMedicalSpecialty(input.symptoms || '', input.specialty);
  const travelMode: TravelMode = input.travelMode || 'driving';

  // 5. Discover Nearby Clinics (with automatic distance extension & actual-location fallback)
  const {
    candidates,
    placesProvider,
    warnings,
    searchedRadiusMeters,
    expandedSearch,
    fallbackUsed,
  } = await discoverNearbyClinics({
    lat: resolvedLocation.lat,
    lng: resolvedLocation.lng,
    specialty: specialtyInfo.specialty,
    radiusMeters: input.radiusMeters ?? 6000,
    locationCity: resolvedLocation.city,
    locationPincode: resolvedLocation.pincode,
    locationLabel: resolvedLocation.label,
    externalProviderOverride: input.externalDirectoryOverride,
    includeInternalDb: input.includeInternalDb,
  });

  if (candidates.length === 0) {
    return {
      ok: true,
      result: {
        specialty: specialtyInfo.specialty,
        specialtyConfidence: specialtyInfo.confidence,
        specialtyDisclaimer: specialtyInfo.disclaimer,
        location: resolvedLocation,
        travelMode,
        searchRadiusKm: Math.round(searchedRadiusMeters / 1000),
        expandedSearch,
        fallbackUsed,
        recommendations: buildClinicRecommendations([], specialtyInfo.specialty),
        clinics: [],
        warnings: [
          ...warnings,
          `No suitable ${specialtyInfo.specialty} clinics were found near ${resolvedLocation.label} (searched up to ${Math.round(searchedRadiusMeters / 1000)} km). Try entering a nearby major locality.`,
        ],
        providerInfo: {
          placesProvider,
          routingProvider: process.env.GOOGLE_MAPS_API_KEY ? 'google_routes' : 'osrm',
        },
        searchedAt: new Date().toISOString(),
      },
    };
  }

  // 6. Compute Actual Road Distance & Travel Duration
  const { metricsById, routingProvider } = await calculateRouteMetricsBatch(
    { lat: resolvedLocation.lat, lng: resolvedLocation.lng },
    candidates.map(c => ({ id: c.id, lat: c.lat, lng: c.lng })),
    travelMode,
    input.routingProviderOverride
  );

  // 7. Enrich Doctor Info, Live Availability, and Verified Consultation Fees
  const now = input.now || new Date();
  const enrichedClinics: DiscoveredClinic[] = candidates.map(cand => {
    const docInfo = enrichDoctorInformation(cand);
    const availability = evaluateClinicAvailability(cand, now);
    const route = metricsById.get(cand.id)!;
    const fee = assessConsultationFee(cand.consultationFee, cand.providerVerified);

    return {
      id: cand.id,
      name: cand.name,
      facilityType: cand.facilityType,
      doctorId: cand.doctorId,
      doctorName: docInfo.doctorName,
      doctorCredentialsVerified: docInfo.doctorCredentialsVerified,
      doctorExperienceYears: docInfo.doctorExperienceYears,
      doctorLicenseNumber: docInfo.doctorLicenseNumber,
      specialization: docInfo.specialization,
      matchedSpecialties: cand.matchedSpecialties,
      address: cand.address,
      city: cand.city,
      pincode: cand.pincode,
      lat: cand.lat,
      lng: cand.lng,
      phone: cand.phone,
      websiteUrl: cand.websiteUrl,
      bookingUrl: cand.bookingUrl,
      imageUrl: cand.imageUrl,
      clinicOpenStatus: availability.clinicOpenStatus,
      operatingHoursText: availability.operatingHoursText,
      doctorAvailabilityStatus: availability.doctorAvailabilityStatus,
      appointmentSlotStatus: availability.appointmentSlotStatus,
      availableSlotsCount: availability.availableSlotsCount,
      nextAvailableSlot: availability.nextAvailableSlot,
      distanceKm: route.distanceKm,
      durationMinutes: route.durationMinutes,
      travelMode: route.travelMode,
      distanceStatus: route.distanceStatus,
      routeSummary: route.routeSummary,
      directionsUrl: route.directionsUrl,
      routePolyline: route.routePolyline,
      consultationFee: fee.consultationFee,
      feeCurrency: fee.feeCurrency,
      feeStatus: fee.feeStatus,
      feeDisplay: fee.feeDisplay,
      additionalChargesNote: fee.additionalChargesNote,
      bookingMode: cand.bookingMode,
      providerSource: cand.providerSource,
      providerVerified: cand.providerVerified,
      rating: cand.rating ?? null,
      userRatingCount: cand.userRatingCount ?? null,
      googleMapsUri: cand.googleMapsUri ?? null,
    };
  });

  // Sort clinics cleanly: open + slots first, then shortest distance
  enrichedClinics.sort((a, b) => {
    const openRank = (c: DiscoveredClinic) =>
      c.clinicOpenStatus === 'open' ? 0 : c.clinicOpenStatus === 'unverified' ? 1 : 2;
    const diff = openRank(a) - openRank(b);
    if (diff !== 0) return diff;
    return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
  });

  if (enrichedClinics.every(c => c.feeStatus === 'unavailable')) {
    warnings.push(
      'Consultation fees are unavailable from the directory for these external clinics; call ahead to verify fees.'
    );
  }
  if (enrichedClinics.some(c => c.distanceStatus === 'unavailable')) {
    warnings.push('Road routing was unavailable for one or more clinics; use the Directions link for live map navigation.');
  }

  // 8. Generate 3 Distinct Recommendations
  const recommendations = buildClinicRecommendations(enrichedClinics, specialtyInfo.specialty);

  return {
    ok: true,
    result: {
      specialty: specialtyInfo.specialty,
      specialtyConfidence: specialtyInfo.confidence,
      specialtyDisclaimer: specialtyInfo.disclaimer,
      location: resolvedLocation,
      travelMode,
      searchRadiusKm: Math.round(searchedRadiusMeters / 1000),
      expandedSearch,
      fallbackUsed,
      recommendations,
      clinics: enrichedClinics,
      warnings,
      providerInfo: {
        placesProvider,
        routingProvider,
        googleMapsConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()),
      },
      searchedAt: new Date().toISOString(),
    },
  };
}
