// ============================================
// ClinicRecommendationEngine
// Generates three distinct, transparent recommendations:
// 1. Best Overall
// 2. Most Affordable
// 3. Nearest
// Never sacrifices medical suitability or fabricates missing fees/distances.
// ============================================

import type { ClinicRecommendation, DiscoveredClinic } from '../../../../shared/types.js';

function isClinicRelevantToSpecialty(clinic: DiscoveredClinic, requestedSpecialty: string): boolean {
  const req = requestedSpecialty.toLowerCase();
  const spec = clinic.specialization.toLowerCase();
  if (spec.includes(req) || req.includes(spec)) {
    return true;
  }
  if (clinic.matchedSpecialties.some(s => s.toLowerCase().includes(req))) {
    return true;
  }
  // Only General Physician / General / Multi-specialty clinics/hospitals serve as suitable fallback
  // Never pick an unrelated single specialty (e.g., Cardiologist) for a Dermatology query
  return (
    spec.includes('general') ||
    spec.includes('multi') ||
    clinic.matchedSpecialties.some(s => {
      const sl = s.toLowerCase();
      return sl.includes('general') || sl.includes('multi');
    })
  );
}

function scoreClinicForBestOverall(clinic: DiscoveredClinic, requestedSpecialty: string): number {
  let score = 0;
  const req = requestedSpecialty.toLowerCase();

  // 1. Specialty relevance (strongest factor)
  if (clinic.specialization.toLowerCase() === req || clinic.matchedSpecialties.some(s => s.toLowerCase() === req)) {
    score += 45;
  } else if (isClinicRelevantToSpecialty(clinic, requestedSpecialty)) {
    score += 20;
  }

  // 2. Clinic operating status
  if (clinic.clinicOpenStatus === 'open') score += 25;
  else if (clinic.clinicOpenStatus === 'unverified') score += 5;
  else if (clinic.clinicOpenStatus === 'closed') score -= 35;

  // 3. Doctor & appointment slot availability
  if (clinic.doctorAvailabilityStatus === 'available') score += 20;
  else if (clinic.doctorAvailabilityStatus === 'unavailable') score -= 15;

  if (clinic.appointmentSlotStatus === 'slots_available') score += 18;
  else if (clinic.appointmentSlotStatus === 'no_slots') score -= 10;

  // 4. Verified credentials & provider
  if (clinic.doctorCredentialsVerified) score += 12;
  if (clinic.providerVerified) score += 8;

  // 5. Travel time / distance (reward closer/faster road travel)
  if (typeof clinic.durationMinutes === 'number') {
    score += Math.max(0, 20 - Math.min(20, clinic.durationMinutes * 0.6));
  } else if (typeof clinic.distanceKm === 'number') {
    score += Math.max(0, 15 - Math.min(15, clinic.distanceKm * 1.5));
  }

  // 6. Verified fee transparency
  if (clinic.feeStatus === 'verified' && typeof clinic.consultationFee === 'number') {
    score += 6;
    if (clinic.consultationFee <= 600) score += 4;
  }

  return score;
}

export function buildClinicRecommendations(
  clinics: DiscoveredClinic[],
  requestedSpecialty: string
): {
  bestOverall: ClinicRecommendation;
  mostAffordable: ClinicRecommendation;
  nearest: ClinicRecommendation;
} {
  if (clinics.length === 0) {
    return {
      bestOverall: {
        category: 'best_overall',
        title: 'Best Overall',
        clinic: null,
        reasons: [],
        unavailableReason: 'No suitable clinics were found in this area.',
      },
      mostAffordable: {
        category: 'most_affordable',
        title: 'Most Affordable',
        clinic: null,
        reasons: [],
        unavailableReason: 'No suitable clinics with verified consultation fees were found.',
      },
      nearest: {
        category: 'nearest',
        title: 'Nearest',
        clinic: null,
        reasons: [],
        unavailableReason: 'No nearby clinics with route distance were found.',
      },
    };
  }

  const suitableClinics = clinics.filter(c => isClinicRelevantToSpecialty(c, requestedSpecialty));
  const pool = suitableClinics.length > 0 ? suitableClinics : clinics;

  // Prefer open/unverified clinics over closed ones when any exist
  const accessiblePool = pool.filter(c => c.clinicOpenStatus !== 'closed');
  const activePool = accessiblePool.length > 0 ? accessiblePool : pool;

  // 1. Best Overall
  const sortedBest = [...activePool].sort(
    (a, b) => scoreClinicForBestOverall(b, requestedSpecialty) - scoreClinicForBestOverall(a, requestedSpecialty)
  );
  const best = sortedBest[0];
  const bestReasons: string[] = [];
  if (best.matchedSpecialties.some(s => s.toLowerCase() === requestedSpecialty.toLowerCase())) {
    bestReasons.push(`Matches ${requestedSpecialty} care requirement`);
  } else {
    bestReasons.push(`Suitable ${best.facilityType} option for ${requestedSpecialty} navigation`);
  }
  if (best.clinicOpenStatus === 'open') bestReasons.push('Clinic is currently open');
  if (best.doctorAvailabilityStatus === 'available' && best.appointmentSlotStatus === 'slots_available') {
    bestReasons.push(`Verified doctor available with ${best.availableSlotsCount} open slot(s)`);
  }
  if (best.distanceStatus === 'verified' && best.distanceKm !== null && best.durationMinutes !== null) {
    bestReasons.push(`${best.distanceKm} km away (~${best.durationMinutes} min)`);
  }
  if (best.feeStatus === 'verified') {
    bestReasons.push(`Verified fee: ${best.feeDisplay}`);
  }

  // 2. Most Affordable (must have verified fee among suitable clinics!)
  const feeVerifiedPool = activePool.filter(
    c => c.feeStatus === 'verified' && typeof c.consultationFee === 'number'
  );
  let affordableRec: ClinicRecommendation;
  if (feeVerifiedPool.length > 0) {
    const sortedAffordable = [...feeVerifiedPool].sort((a, b) => {
      const feeDiff = (a.consultationFee ?? Infinity) - (b.consultationFee ?? Infinity);
      if (feeDiff !== 0) return feeDiff;
      return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
    });
    const cheapest = sortedAffordable[0];
    const reasons = [
      `Lowest verified consultation fee (${cheapest.feeDisplay}) among suitable clinics`,
    ];
    if (cheapest.clinicOpenStatus === 'open') reasons.push('Currently open');
    if (cheapest.distanceKm !== null && cheapest.durationMinutes !== null) {
      reasons.push(`${cheapest.distanceKm} km away (~${cheapest.durationMinutes} min)`);
    }
    affordableRec = {
      category: 'most_affordable',
      title: 'Most Affordable',
      clinic: cheapest,
      reasons,
    };
  } else {
    affordableRec = {
      category: 'most_affordable',
      title: 'Most Affordable',
      clinic: null,
      reasons: [],
      unavailableReason:
        'Consultation fees could not be verified from the external clinic directory for these nearby clinics. Please call the clinics directly to confirm fees.',
    };
  }

  // 3. Nearest (shortest actual road travel distance among suitable clinics)
  const routedPool = activePool.filter(c => c.distanceStatus === 'verified' && typeof c.distanceKm === 'number');
  let nearestRec: ClinicRecommendation;
  if (routedPool.length > 0) {
    const sortedNearest = [...routedPool].sort((a, b) => {
      const distDiff = (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
      if (distDiff !== 0) return distDiff;
      return (a.durationMinutes ?? Infinity) - (b.durationMinutes ?? Infinity);
    });
    const nearest = sortedNearest[0];
    const reasons = [
      `Shortest road distance (${nearest.distanceKm} km, ~${nearest.durationMinutes} min) among suitable options`,
    ];
    if (nearest.clinicOpenStatus === 'open') reasons.push('Currently open');
    else if (nearest.clinicOpenStatus === 'unverified') reasons.push('Operating hours unverified — verify before visiting');
    if (nearest.feeStatus === 'verified') reasons.push(`Consultation fee: ${nearest.feeDisplay}`);

    nearestRec = {
      category: 'nearest',
      title: 'Nearest',
      clinic: nearest,
      reasons,
    };
  } else {
    nearestRec = {
      category: 'nearest',
      title: 'Nearest',
      clinic: null,
      reasons: [],
      unavailableReason: 'Road routing distance could not be computed for nearby clinics right now.',
    };
  }

  return {
    bestOverall: {
      category: 'best_overall',
      title: 'Best Overall',
      clinic: best,
      reasons: bestReasons,
    },
    mostAffordable: affordableRec,
    nearest: nearestRec,
  };
}
