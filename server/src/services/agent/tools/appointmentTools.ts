// ============================================
// MediMate AI — Modular Appointment Agent Tools
// Real search, live slot check, confirmed booking,
// verified cancellation & rescheduling with audit logging.
// ============================================

import { query, queryOne, execute } from '../../../db/helpers.js';
import { getDoctorAvailableSlotsForDate, submitDiscoveryBooking } from '../../discovery/index.js';
import { recordAuditLog } from '../auditAndMemoryService.js';
import { getIstTodayYyyyMmDd, addDaysYyyyMmDd } from '../dateTimeParser.js';
import type { AppointmentOptionCard } from '../../../../../shared/types.js';

export function searchAvailableAppointments(params: {
  specialty?: string;
  doctorName?: string;
  date: string;
  preferredTime?: string;
  consultationType?: 'in_person' | 'online';
}): { ok: boolean; options: AppointmentOptionCard[]; message: string } {
  const rows = query(`
    SELECT u.id as doctor_id, u.full_name, u.phone,
           dp.specialization, dp.clinic_name, dp.clinic_address, dp.city, dp.pincode,
           dp.consultation_fee, dp.is_verified, dp.available_for_online
    FROM users u
    JOIN doctor_profiles dp ON dp.user_id = u.id
    WHERE dp.is_verified = 1
  `);

  const specReq = (params.specialty || '').toLowerCase().trim();
  const docReq = (params.doctorName || '').toLowerCase().trim();

  const matchingDocs = rows.filter(r => {
    const docSpec = String(r.specialization || '').toLowerCase();
    const fullName = String(r.full_name || '').toLowerCase();
    if (docReq && !fullName.includes(docReq)) return false;
    if (!specReq || specReq === 'any' || specReq === 'doctor') return true;
    return (
      docSpec.includes(specReq) ||
      specReq.includes(docSpec) ||
      (specReq.includes('general') && (docSpec.includes('general') || docSpec.includes('family')))
    );
  });

  if (matchingDocs.length === 0) {
    return {
      ok: false,
      options: [],
      message: specReq
        ? `No verified ${params.specialty} doctors are currently registered in the MediMate directory.`
        : 'No verified doctors matched your criteria.',
    };
  }

  const options: AppointmentOptionCard[] = [];
  for (const doc of matchingDocs) {
    const slotInfo = getDoctorAvailableSlotsForDate(doc.doctor_id, params.date);
    const openSlots = slotInfo.slots.filter(s => s.available).map(s => s.time);
    if (openSlots.length === 0) continue;

    let chosenSlot = openSlots[0];
    if (params.preferredTime) {
      if (openSlots.includes(params.preferredTime)) {
        chosenSlot = params.preferredTime;
      } else {
        // Pick closest open slot on that date
        const [ph, pm] = params.preferredTime.split(':').map(Number);
        const targetMins = (ph || 0) * 60 + (pm || 0);
        chosenSlot = [...openSlots].sort((a, b) => {
          const [ah, am] = a.split(':').map(Number);
          const [bh, bm] = b.split(':').map(Number);
          return Math.abs(ah * 60 + am - targetMins) - Math.abs(bh * 60 + bm - targetMins);
        })[0];
      }
    }

    options.push({
      optionNumber: options.length + 1,
      doctorId: doc.doctor_id,
      doctorName: doc.full_name,
      specialization: doc.specialization,
      clinicName: doc.clinic_name || `${doc.full_name} Clinic`,
      clinicAddress: doc.clinic_address || [doc.city, doc.pincode].filter(Boolean).join(', ') || 'Bengaluru',
      date: params.date,
      timeSlot: chosenSlot,
      availableSlots: openSlots,
      consultationFee: typeof doc.consultation_fee === 'number' ? doc.consultation_fee : null,
      consultationType: params.consultationType || 'in_person',
    });
  }

  if (options.length === 0) {
    return {
      ok: false,
      options: [],
      message: `Verified doctors matched (${matchingDocs.map(d => d.full_name).join(', ')}), but no open slots remain on ${params.date}.`,
    };
  }

  return {
    ok: true,
    options,
    message: `Found ${options.length} available doctor option(s) on ${params.date}.`,
  };
}

/**
 * Automatically finds the chronologically earliest open verified doctor slot
 * across today and the next 6 days in Asia/Kolkata timezone.
 */
export function findEarliestAvailableAppointment(params: {
  specialty?: string;
  doctorName?: string;
  consultationType?: 'in_person' | 'online';
}): { ok: boolean; option?: AppointmentOptionCard; message: string } {
  const todayIst = getIstTodayYyyyMmDd();
  for (let offset = 0; offset <= 6; offset++) {
    const date = offset === 0 ? todayIst : addDaysYyyyMmDd(todayIst, offset);
    const search = searchAvailableAppointments({
      specialty: params.specialty,
      doctorName: params.doctorName,
      date,
      consultationType: params.consultationType,
    });
    if (search.ok && search.options.length > 0) {
      // Pick the option with the earliest chronological timeSlot on this date
      const earliest = [...search.options].sort((a, b) => a.timeSlot.localeCompare(b.timeSlot))[0];
      return {
        ok: true,
        option: earliest,
        message: `Earliest available slot: ${earliest.doctorName} (${earliest.specialization}) on ${earliest.date} at ${earliest.timeSlot}.`,
      };
    }
  }
  return {
    ok: false,
    message: params.specialty
      ? `No open slots were found for ${params.specialty} in the next 7 days.`
      : 'No open MediMate doctor slots were found in the next 7 days.',
  };
}

export async function bookAppointmentVerified(params: {
  patientUserId: string;
  option: AppointmentOptionCard;
  symptoms?: string;
  consentGranted: boolean;
}) {
  const result = await submitDiscoveryBooking({
    patientUserId: params.patientUserId,
    clinicId: `medimate-${params.option.doctorId}`,
    clinicName: params.option.clinicName,
    clinicAddress: params.option.clinicAddress,
    doctorId: params.option.doctorId,
    bookingMode: 'medimate_live',
    date: params.option.date,
    timeSlot: params.option.timeSlot,
    consultationType: params.option.consultationType,
    symptoms: params.symptoms,
    consentToShareDetails: params.consentGranted,
  });

  if (result.booked && result.appointmentId) {
    // Double-check DB persistence
    const verified = queryOne('SELECT id, booking_reference, status FROM appointments WHERE id = ?', [
      result.appointmentId,
    ]);
    if (!verified) {
      return {
        ...result,
        booked: false,
        status: 'failed' as const,
        message: 'Database verification failed after booking attempt. Your appointment was not confirmed.',
      };
    }
    recordAuditLog(
      params.patientUserId,
      'sakhi_appointment_booked',
      'appointment',
      result.appointmentId,
      {
        doctorId: params.option.doctorId,
        doctorName: params.option.doctorName,
        date: params.option.date,
        timeSlot: params.option.timeSlot,
        bookingReference: result.bookingReference,
      }
    );
  }

  return result;
}

export function resolveUserAppointment(
  userId: string,
  opts?: { appointmentId?: string; referenceHint?: string; targetDate?: string }
): any | null {
  if (opts?.appointmentId) {
    const exact = queryOne(
      `SELECT a.*, u.full_name as doctor_name, dp.specialization
       FROM appointments a
       JOIN users u ON a.doctor_id = u.id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
       WHERE a.id = ? AND a.patient_id = ? AND a.status != 'cancelled'`,
      [opts.appointmentId, userId]
    );
    if (exact) return exact;
  }

  if (opts?.targetDate) {
    const byDate = queryOne(
      `SELECT a.*, u.full_name as doctor_name, dp.specialization
       FROM appointments a
       JOIN users u ON a.doctor_id = u.id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
       WHERE a.patient_id = ? AND a.date = ? AND a.status NOT IN ('cancelled', 'completed')
       ORDER BY a.created_at DESC LIMIT 1`,
      [userId, opts.targetDate]
    );
    if (byDate) return byDate;
  }

  // Fallback to latest active upcoming/pending booking
  return queryOne(
    `SELECT a.*, u.full_name as doctor_name, dp.specialization
     FROM appointments a
     JOIN users u ON a.doctor_id = u.id
     LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
     WHERE a.patient_id = ? AND a.status NOT IN ('cancelled', 'completed')
     ORDER BY a.created_at DESC LIMIT 1`,
    [userId]
  );
}

export function cancelAppointmentVerified(params: {
  userId: string;
  appointmentId: string;
  reason?: string;
}): { ok: boolean; appointment?: any; error?: string } {
  const appt = queryOne(
    `SELECT a.*, u.full_name as doctor_name
     FROM appointments a
     JOIN users u ON a.doctor_id = u.id
     WHERE a.id = ? AND a.patient_id = ?`,
    [params.appointmentId, params.userId]
  );

  if (!appt) {
    return { ok: false, error: 'The target appointment was not found or belongs to another account.' };
  }
  if (appt.status === 'cancelled') {
    return { ok: false, error: 'This appointment is already cancelled.' };
  }

  execute(
    `UPDATE appointments
     SET status = 'cancelled',
         cancelled_at = datetime('now'),
         cancel_reason = ?,
         updated_at = datetime('now')
     WHERE id = ? AND patient_id = ?`,
    [params.reason || 'Cancelled by patient via Sakhi AI', params.appointmentId, params.userId]
  );

  const verified = queryOne('SELECT id, status FROM appointments WHERE id = ?', [params.appointmentId]);
  if (!verified || verified.status !== 'cancelled') {
    return { ok: false, error: 'Database verification failed while cancelling appointment.' };
  }

  recordAuditLog(params.userId, 'sakhi_appointment_cancelled', 'appointment', params.appointmentId, {
    doctorName: appt.doctor_name,
    date: appt.date,
    timeSlot: appt.time_slot,
    reason: params.reason || 'Cancelled via Sakhi AI',
  });

  return { ok: true, appointment: appt };
}

export function rescheduleAppointmentVerified(params: {
  userId: string;
  appointmentId: string;
  newDate: string;
  newTimeSlot: string;
}): { ok: boolean; appointment?: any; error?: string } {
  const appt = queryOne(
    `SELECT a.*, u.full_name as doctor_name
     FROM appointments a
     JOIN users u ON a.doctor_id = u.id
     WHERE a.id = ? AND a.patient_id = ? AND a.status NOT IN ('cancelled', 'completed')`,
    [params.appointmentId, params.userId]
  );

  if (!appt) {
    return { ok: false, error: 'No active appointment was found to reschedule.' };
  }

  const slotInfo = getDoctorAvailableSlotsForDate(appt.doctor_id, params.newDate);
  const targetSlot = slotInfo.slots.find(s => s.time === params.newTimeSlot && s.available);
  if (!targetSlot) {
    const altSlots = slotInfo.slots.filter(s => s.available).slice(0, 4).map(s => s.time);
    return {
      ok: false,
      error:
        altSlots.length > 0
          ? `Slot ${params.newTimeSlot} on ${params.newDate} is unavailable for ${appt.doctor_name}. Available slots: ${altSlots.join(', ')}.`
          : `No open slots are available on ${params.newDate} for ${appt.doctor_name}.`,
    };
  }

  // Prevent patient double-booking against another active appointment at the target date/time
  const patientConflict = queryOne(
    `SELECT id, booking_reference FROM appointments
     WHERE patient_id = ? AND id != ? AND date = ? AND time_slot = ? AND status NOT IN ('cancelled')`,
    [params.userId, params.appointmentId, params.newDate, params.newTimeSlot]
  );
  if (patientConflict) {
    return {
      ok: false,
      error: `You already have another active appointment on ${params.newDate} at ${params.newTimeSlot}. Please choose a different time.`,
    };
  }

  execute(
    `UPDATE appointments
     SET date = ?,
         time_slot = ?,
         updated_at = datetime('now')
     WHERE id = ? AND patient_id = ?`,
    [params.newDate, params.newTimeSlot, params.appointmentId, params.userId]
  );

  const verified = queryOne('SELECT id, date, time_slot FROM appointments WHERE id = ?', [
    params.appointmentId,
  ]);
  if (!verified || verified.date !== params.newDate || verified.time_slot !== params.newTimeSlot) {
    return { ok: false, error: 'Reschedule verification failed in database.' };
  }

  recordAuditLog(params.userId, 'sakhi_appointment_rescheduled', 'appointment', params.appointmentId, {
    doctorName: appt.doctor_name,
    previousDate: appt.date,
    previousTime: appt.time_slot,
    newDate: params.newDate,
    newTimeSlot: params.newTimeSlot,
  });

  return {
    ok: true,
    appointment: { ...appt, date: params.newDate, time_slot: params.newTimeSlot },
  };
}
