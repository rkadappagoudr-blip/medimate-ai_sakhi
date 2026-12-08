// ============================================
// AppointmentBookingService
// Handles consent verification, duplicate booking prevention,
// live MediMate doctor bookings, provider failure handling,
// and honest external-contact fallback (never claims unconfirmed bookings).
// ============================================

import { v4 as uuidv4 } from 'uuid';
import { execute, queryOne } from '../../db/helpers.js';
import { getDoctorAvailableSlotsForDate } from './ClinicAvailabilityService.js';

export interface DiscoveryBookingRequest {
  patientUserId: string;
  clinicId: string;
  clinicName: string;
  clinicAddress: string;
  doctorId?: string;
  bookingMode: 'medimate_live' | 'external_contact';
  date: string;
  timeSlot: string;
  consultationType: 'in_person' | 'online';
  symptoms?: string;
  consentToShareDetails: boolean;
  phone?: string | null;
  bookingUrl?: string | null;
  directionsUrl?: string;
}

export interface DiscoveryBookingResult {
  booked: boolean;
  status: 'confirmed_request' | 'external_action_required' | 'failed';
  bookingReference?: string;
  appointmentId?: string;
  message: string;
  clinicName: string;
  clinicAddress: string;
  date?: string;
  timeSlot?: string;
  consultationFee?: number | null;
  phone?: string | null;
  bookingUrl?: string | null;
  directionsUrl?: string;
  errorCode?: string;
}

export interface ExternalBookingProviderAdapter {
  submitBooking(req: DiscoveryBookingRequest): Promise<{ ok: boolean; reference?: string; error?: string }>;
}

export async function submitDiscoveryBooking(
  req: DiscoveryBookingRequest,
  externalAdapter?: ExternalBookingProviderAdapter
): Promise<DiscoveryBookingResult> {
  if (req.consentToShareDetails !== true) {
    return {
      booked: false,
      status: 'failed',
      errorCode: 'CONSENT_REQUIRED',
      message: 'Explicit consent is required before sharing your booking details with the clinic or doctor.',
      clinicName: req.clinicName,
      clinicAddress: req.clinicAddress,
    };
  }

  // External directory clinics without live booking integration
  if (req.bookingMode === 'external_contact' && !externalAdapter) {
    return {
      booked: false,
      status: 'external_action_required',
      clinicName: req.clinicName,
      clinicAddress: req.clinicAddress,
      phone: req.phone || null,
      bookingUrl: req.bookingUrl || null,
      directionsUrl: req.directionsUrl,
      message:
        'Online slot booking is not connected for this external clinic directory listing, so your appointment has NOT been booked yet. Please contact the clinic directly using the verified phone number or official website below.',
    };
  }

  // If external booking adapter is supplied (e.g. partner provider)
  if (externalAdapter) {
    try {
      const extRes = await externalAdapter.submitBooking(req);
      if (!extRes.ok || !extRes.reference) {
        return {
          booked: false,
          status: 'failed',
          errorCode: 'PROVIDER_BOOKING_FAILED',
          clinicName: req.clinicName,
          clinicAddress: req.clinicAddress,
          phone: req.phone || null,
          bookingUrl: req.bookingUrl || null,
          directionsUrl: req.directionsUrl,
          message:
            extRes.error ||
            'The external booking provider failed to confirm your appointment. Your appointment has NOT been booked. Please call the clinic directly or try again.',
        };
      }
      return {
        booked: true,
        status: 'confirmed_request',
        bookingReference: extRes.reference,
        clinicName: req.clinicName,
        clinicAddress: req.clinicAddress,
        date: req.date,
        timeSlot: req.timeSlot,
        directionsUrl: req.directionsUrl,
        message: `Appointment confirmed with ${req.clinicName} (Reference: ${extRes.reference}).`,
      };
    } catch {
      return {
        booked: false,
        status: 'failed',
        errorCode: 'PROVIDER_UNREACHABLE',
        clinicName: req.clinicName,
        clinicAddress: req.clinicAddress,
        phone: req.phone || null,
        bookingUrl: req.bookingUrl || null,
        directionsUrl: req.directionsUrl,
        message:
          'Unable to reach the external booking provider right now. Your appointment has NOT been booked.',
      };
    }
  }

  // Live MediMate Verified Doctor Booking
  const doctorId = (req.doctorId || '').trim();
  if (!doctorId || !req.date || !req.timeSlot) {
    return {
      booked: false,
      status: 'failed',
      errorCode: 'INVALID_BOOKING_INPUT',
      message: 'Doctor, date, and time slot are required to complete booking.',
      clinicName: req.clinicName,
      clinicAddress: req.clinicAddress,
    };
  }

  const doc = queryOne(
    `SELECT u.id, u.full_name, u.phone, dp.clinic_name, dp.clinic_address, dp.consultation_fee
     FROM users u
     JOIN doctor_profiles dp ON dp.user_id = u.id
     WHERE u.id = ?`,
    [doctorId]
  );
  if (!doc) {
    return {
      booked: false,
      status: 'failed',
      errorCode: 'DOCTOR_NOT_FOUND',
      message: 'Selected verified doctor was not found.',
      clinicName: req.clinicName,
      clinicAddress: req.clinicAddress,
    };
  }

  // Check duplicate booking by the same patient on the same date & time slot
  const duplicate = queryOne(
    `SELECT id, booking_reference FROM appointments
     WHERE patient_id = ? AND date = ? AND time_slot = ? AND status NOT IN ('cancelled')`,
    [req.patientUserId, req.date, req.timeSlot]
  );
  if (duplicate) {
    return {
      booked: false,
      status: 'failed',
      errorCode: 'DUPLICATE_BOOKING',
      message: `You already have an active appointment booked on ${req.date} at ${req.timeSlot}${
        duplicate.booking_reference ? ` (Ref: ${duplicate.booking_reference})` : ''
      }.`,
      clinicName: doc.clinic_name || req.clinicName,
      clinicAddress: doc.clinic_address || req.clinicAddress,
    };
  }

  // Check slot availability against doctor schedule & existing bookings
  const { slots, doctorHasSchedule } = getDoctorAvailableSlotsForDate(doctorId, req.date);
  const matchingSlot = slots.find(s => s.time === req.timeSlot);
  if (!doctorHasSchedule || !matchingSlot || !matchingSlot.available) {
    return {
      booked: false,
      status: 'failed',
      errorCode: 'SLOT_UNAVAILABLE',
      message: `The ${req.timeSlot} slot on ${req.date} is no longer available. Please choose another available slot.`,
      clinicName: doc.clinic_name || req.clinicName,
      clinicAddress: doc.clinic_address || req.clinicAddress,
    };
  }

  const appointmentId = uuidv4();
  const bookingReference = `MED-${Date.now().toString(36).toUpperCase().slice(-5)}-${appointmentId.slice(0, 4).toUpperCase()}`;

  execute(
    `INSERT INTO appointments (
       id, patient_id, doctor_id, booked_by, date, time_slot, consultation_type,
       status, symptoms, booking_reference, clinic_name, clinic_address
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    [
      appointmentId,
      req.patientUserId,
      doctorId,
      req.patientUserId,
      req.date,
      req.timeSlot,
      req.consultationType || 'in_person',
      req.symptoms || null,
      bookingReference,
      doc.clinic_name || req.clinicName,
      doc.clinic_address || req.clinicAddress,
    ]
  );

  // Patient & Doctor notifications
  execute(
    `INSERT INTO notifications (id, user_id, type, title, message, related_id)
     VALUES (?, ?, 'appointment_reminder', 'Appointment Submitted via Sakhi', ?, ?)`,
    [
      uuidv4(),
      req.patientUserId,
      `Appointment request (${bookingReference}) with ${doc.full_name} at ${doc.clinic_name || req.clinicName} for ${req.date} at ${req.timeSlot} has been submitted.`,
      appointmentId,
    ]
  );
  execute(
    `INSERT INTO notifications (id, user_id, type, title, message, related_id)
     VALUES (?, ?, 'appointment_reminder', 'New Sakhi Smart Discovery Booking', ?, ?)`,
    [
      uuidv4(),
      doctorId,
      `New consultation request (${bookingReference}) received for ${req.date} at ${req.timeSlot}.`,
      appointmentId,
    ]
  );

  return {
    booked: true,
    status: 'confirmed_request',
    bookingReference,
    appointmentId,
    clinicName: doc.clinic_name || req.clinicName,
    clinicAddress: doc.clinic_address || req.clinicAddress,
    date: req.date,
    timeSlot: req.timeSlot,
    consultationFee: typeof doc.consultation_fee === 'number' ? doc.consultation_fee : null,
    phone: doc.phone || null,
    directionsUrl: req.directionsUrl,
    message: `Appointment request submitted for ${req.date} at ${req.timeSlot} with ${doc.full_name}. Reference: ${bookingReference}.`,
  };
}
