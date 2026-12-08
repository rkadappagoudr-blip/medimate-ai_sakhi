// ============================================
// ConsultationFeeService
// Formats verified consultation fees in INR (₹).
// Never estimates or invents unavailable fees.
// ============================================

import type { FeeStatus } from '../../../../shared/types.js';

export interface FeeAssessment {
  consultationFee: number | null;
  feeCurrency: 'INR';
  feeStatus: FeeStatus;
  feeDisplay: string;
  additionalChargesNote: string;
}

const DEFAULT_ADDITIONAL_CHARGES_NOTE =
  'Consultation fee only. Diagnostic tests, procedures, or clinic registration charges (if applicable) are separate.';

export function assessConsultationFee(
  rawFee: number | null | undefined,
  isVerifiedProvider: boolean
): FeeAssessment {
  if (isVerifiedProvider && typeof rawFee === 'number' && Number.isFinite(rawFee) && rawFee >= 0) {
    return {
      consultationFee: Math.round(rawFee),
      feeCurrency: 'INR',
      feeStatus: 'verified',
      feeDisplay: `₹${Math.round(rawFee)}`,
      additionalChargesNote: DEFAULT_ADDITIONAL_CHARGES_NOTE,
    };
  }

  return {
    consultationFee: null,
    feeCurrency: 'INR',
    feeStatus: 'unavailable',
    feeDisplay: 'Fee not available',
    additionalChargesNote: 'Fee could not be verified from directory. Please confirm consultation & additional charges directly with the clinic.',
  };
}
