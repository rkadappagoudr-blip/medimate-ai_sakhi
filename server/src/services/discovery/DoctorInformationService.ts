// ============================================
// DoctorInformationService
// Enriches verified MediMate doctor details and preserves strict
// distinction between verified doctors and unverified external listings.
// ============================================

import { queryOne } from '../../db/helpers.js';
import type { RawClinicCandidate } from './NearbyClinicDiscoveryService.js';

export interface EnrichedDoctorInfo {
  doctorName: string | null;
  doctorCredentialsVerified: boolean;
  doctorExperienceYears: number | null;
  doctorLicenseNumber: string | null;
  specialization: string;
}

export function enrichDoctorInformation(candidate: RawClinicCandidate): EnrichedDoctorInfo {
  if (candidate.providerSource === 'medimate_verified' && candidate.doctorId) {
    const doc = queryOne(
      `SELECT u.full_name, dp.specialization, dp.license_number, dp.experience, dp.is_verified
       FROM users u
       JOIN doctor_profiles dp ON dp.user_id = u.id
       WHERE u.id = ?`,
      [candidate.doctorId]
    );
    if (doc) {
      return {
        doctorName: doc.full_name,
        doctorCredentialsVerified: Boolean(doc.is_verified),
        doctorExperienceYears: typeof doc.experience === 'number' ? doc.experience : null,
        doctorLicenseNumber: doc.license_number || null,
        specialization: doc.specialization || candidate.specialization,
      };
    }
  }

  return {
    doctorName: candidate.doctorName || null,
    doctorCredentialsVerified: candidate.doctorCredentialsVerified,
    doctorExperienceYears: candidate.doctorExperienceYears ?? null,
    doctorLicenseNumber: candidate.doctorLicenseNumber ?? null,
    specialization: candidate.specialization,
  };
}
