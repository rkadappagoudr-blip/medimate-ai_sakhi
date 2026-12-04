import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/auth.js';
import { query, queryOne, execute } from '../db/helpers.js';

const router = Router();

// Available slots for a doctor on a specific date
router.get('/slots/:doctorId/:date', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { doctorId, date } = req.params;
    const dayOfWeek = new Date(date).getDay();

    const avail = queryOne(
      'SELECT * FROM doctor_availability WHERE doctor_id = ? AND day_of_week = ? AND is_active = 1',
      [doctorId, dayOfWeek]
    );

    // Default slots if not explicitly defined
    const defaultSlots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
    let configuredSlots = defaultSlots;
    if (avail && avail.start_time && avail.end_time) {
      const [sh, sm] = String(avail.start_time).split(':').map(Number);
      const [eh, em] = String(avail.end_time).split(':').map(Number);
      const dur = Number(avail.slot_duration) > 0 ? Number(avail.slot_duration) : 30;
      if (!isNaN(sh) && !isNaN(sm) && !isNaN(eh) && !isNaN(em)) {
        const startMin = sh * 60 + sm;
        const endMin = eh * 60 + em;
        const generated: string[] = [];
        for (let m = startMin; m + dur <= endMin; m += dur) {
          const hh = String(Math.floor(m / 60)).padStart(2, '0');
          const mm = String(m % 60).padStart(2, '0');
          generated.push(`${hh}:${mm}`);
        }
        if (generated.length > 0) configuredSlots = generated;
      }
    }

    const booked = query(
      "SELECT time_slot FROM appointments WHERE doctor_id = ? AND date = ? AND status NOT IN ('cancelled')",
      [doctorId, date]
    ).map(b => b.time_slot);

    const slotList = configuredSlots.map(time => ({
      time,
      available: !booked.includes(time)
    }));

    res.json({ success: true, data: slotList });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch slots' });
  }
});

// Book appointment
router.post('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { doctorId, date, timeSlot, consultationType, symptoms, notes, patientId: requestedPatientId } = req.body;
    if (!doctorId || !date || !timeSlot) {
      res.status(400).json({ success: false, error: 'Doctor, date, and time slot are required' });
      return;
    }

    let patientId = req.user!.userId;
    const bookedBy = req.user!.userId;

    // Allow an authorized guardian to book on behalf of a connected patient
    if (requestedPatientId && requestedPatientId !== req.user!.userId) {
      const rel = queryOne(
        `SELECT permissions FROM guardian_relationships
         WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
        [requestedPatientId, req.user!.userId]
      );
      if (!rel) {
        res.status(403).json({ success: false, error: 'You are not authorized to book appointments for this patient.' });
        return;
      }
      try {
        const perms = JSON.parse(rel.permissions || '{}');
        if (perms.bookAppointments === false && perms.book_appointments === false) {
          res.status(403).json({ success: false, error: 'You do not have appointment booking permission for this patient.' });
          return;
        }
      } catch {
        // Ignore malformed permissions JSON and allow accepted guardian
      }
      patientId = requestedPatientId;
    }

    // Check conflict
    const conflict = queryOne(
      "SELECT id FROM appointments WHERE doctor_id = ? AND date = ? AND time_slot = ? AND status NOT IN ('cancelled')",
      [doctorId, date, timeSlot]
    );
    if (conflict) {
      res.status(409).json({ success: false, error: 'This time slot has already been booked. Please choose another.' });
      return;
    }

    const id = uuidv4();

    execute(
      `INSERT INTO appointments (id, patient_id, doctor_id, booked_by, date, time_slot, consultation_type, status, symptoms, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [id, patientId, doctorId, bookedBy, date, timeSlot, consultationType || 'in_person', symptoms || null, notes || null]
    );

    // Create booking request notification for patient
    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, related_id)
       VALUES (?, ?, 'appointment_reminder', 'Appointment Request Submitted', ?, ?)`,
      [uuidv4(), patientId, `Your consultation request for ${date} at ${timeSlot} has been sent to the doctor.`, id]
    );

    // Create notification for the doctor as well
    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, related_id)
       VALUES (?, ?, 'appointment_reminder', 'New Appointment Request', ?, ?)`,
      [uuidv4(), doctorId, `A new consultation request has been received for ${date} at ${timeSlot}.`, id]
    );

    res.status(201).json({
      success: true,
      data: {
        id,
        doctorId,
        date,
        timeSlot,
        consultationType: consultationType || 'in_person',
        status: 'pending'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to book appointment' });
  }
});

// List appointments for user (as patient or doctor)
router.get('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const role = req.user!.activeRole;

    let sql = '';
    let params = [userId];

    if (role === 'doctor') {
      sql = `
        SELECT a.*, u.full_name as patient_name, u.phone as patient_phone
        FROM appointments a
        JOIN users u ON a.patient_id = u.id
        WHERE a.doctor_id = ?
        ORDER BY a.date DESC, a.time_slot DESC
      `;
    } else if (role === 'guardian') {
      sql = `
        SELECT DISTINCT a.*, u.full_name as doctor_name, dp.specialization as doctor_specialization, dp.clinic_name, pu.full_name as patient_name
        FROM appointments a
        JOIN users u ON a.doctor_id = u.id
        JOIN users pu ON a.patient_id = pu.id
        LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
        LEFT JOIN guardian_relationships gr ON gr.patient_user_id = a.patient_id AND gr.guardian_user_id = ? AND gr.status = 'accepted'
        WHERE a.booked_by = ? OR gr.id IS NOT NULL
        ORDER BY a.date DESC, a.time_slot DESC
      `;
      params = [userId, userId];
    } else {
      sql = `
        SELECT a.*, u.full_name as doctor_name, dp.specialization as doctor_specialization, dp.clinic_name
        FROM appointments a
        JOIN users u ON a.doctor_id = u.id
        LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
        WHERE a.patient_id = ?
        ORDER BY a.date DESC, a.time_slot DESC
      `;
    }

    const appts = query(sql, params).map(a => ({
      id: a.id,
      patientId: a.patient_id,
      doctorId: a.doctor_id,
      bookedBy: a.booked_by,
      date: a.date,
      timeSlot: a.time_slot,
      consultationType: a.consultation_type,
      status: a.status,
      symptoms: a.symptoms,
      notes: a.notes,
      followUpInstructions: a.follow_up_instructions,
      doctorName: a.doctor_name,
      doctorSpecialization: a.doctor_specialization,
      clinicName: a.clinic_name,
      patientName: a.patient_name,
      patientPhone: a.patient_phone,
      createdAt: a.created_at,
    }));

    res.json({ success: true, data: appts });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch appointments' });
  }
});

// Doctor Accept or Reject Appointment
router.put('/:id/respond', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { action, reason } = req.body; // action: 'accept' | 'reject'
    if (!action || (action !== 'accept' && action !== 'reject')) {
      res.status(400).json({ success: false, error: "Action must be 'accept' or 'reject'" });
      return;
    }

    const appt = queryOne('SELECT * FROM appointments WHERE id = ?', [req.params.id]);
    if (!appt) {
      res.status(404).json({ success: false, error: 'Appointment not found' });
      return;
    }

    // Verify doctor ownership
    if (appt.doctor_id !== req.user!.userId) {
      res.status(403).json({ success: false, error: 'Only the assigned physician can respond to this appointment' });
      return;
    }

    const doctor = queryOne('SELECT full_name FROM users WHERE id = ?', [appt.doctor_id]);
    const patient = queryOne('SELECT full_name FROM users WHERE id = ?', [appt.patient_id]);
    const rawDocName = doctor?.full_name || 'Specialist';
    const docName = rawDocName.startsWith('Dr.') ? rawDocName : `Dr. ${rawDocName}`;
    const patientName = patient?.full_name || 'Patient';

    const newStatus = action === 'accept' ? 'confirmed' : 'cancelled';
    const responseNote = action === 'accept' ? 'Confirmed by doctor' : (reason || 'Declined by doctor due to schedule unavailability');

    execute(
      `UPDATE appointments SET status = ?, cancel_reason = ?, updated_at = datetime('now') WHERE id = ?`,
      [newStatus, action === 'reject' ? responseNote : null, appt.id]
    );

    // 1. Notify Patient
    const patientTitle = action === 'accept' ? 'Appointment Confirmed!' : 'Appointment Declined';
    const patientMsg = action === 'accept'
      ? `${docName} has confirmed your appointment for ${appt.date} at ${appt.time_slot}.`
      : `${docName} was unable to accept your appointment for ${appt.date} at ${appt.time_slot}. Reason: ${responseNote}`;

    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, related_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        appt.patient_id,
        action === 'accept' ? 'appointment_confirmed' : 'appointment_cancelled',
        patientTitle,
        patientMsg,
        appt.id
      ]
    );

    // 2. Notify All Authorized Guardians / Caretakers of this Patient
    const guardians = query(
      `SELECT guardian_user_id FROM guardian_relationships 
       WHERE patient_user_id = ? AND status = 'accepted'`,
      [appt.patient_id]
    );

    for (const g of guardians) {
      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, related_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          g.guardian_user_id,
          action === 'accept' ? 'appointment_confirmed' : 'appointment_cancelled',
          `Patient Appointment ${action === 'accept' ? 'Confirmed' : 'Declined'}`,
          `Consultation for ${patientName} on ${appt.date} at ${appt.time_slot} was ${action === 'accept' ? 'confirmed' : 'declined'} by ${docName}.`,
          appt.id
        ]
      );
    }

    res.json({
      success: true,
      message: `Appointment ${action === 'accept' ? 'accepted and confirmed' : 'declined'} successfully. Notifications sent to patient and authorized caretakers.`,
      data: {
        id: appt.id,
        status: newStatus,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to process appointment response' });
  }
});

// Cancel appointment
router.put('/:id/cancel', authenticateToken, (req: Request, res: Response): void => {
  try {
    const appt = queryOne('SELECT * FROM appointments WHERE id = ?', [req.params.id]);
    if (!appt) {
      res.status(404).json({ success: false, error: 'Appointment not found' });
      return;
    }

    const userId = req.user!.userId;
    const isGuardian = queryOne(
      `SELECT id FROM guardian_relationships WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
      [appt.patient_id, userId]
    );
    if (appt.patient_id !== userId && appt.booked_by !== userId && appt.doctor_id !== userId && !isGuardian) {
      res.status(403).json({ success: false, error: 'Permission denied to cancel this appointment' });
      return;
    }

    const { reason } = req.body;
    execute(
      `UPDATE appointments SET status = 'cancelled', cancelled_at = datetime('now'), cancel_reason = ?, updated_at = datetime('now') WHERE id = ?`,
      [reason || 'Patient requested cancellation', req.params.id]
    );
    res.json({ success: true, message: 'Appointment cancelled successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to cancel appointment' });
  }
});

// Delete appointment
router.delete('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const appt = queryOne('SELECT * FROM appointments WHERE id = ?', [req.params.id]);
    if (!appt) {
      res.status(404).json({ success: false, error: 'Appointment not found' });
      return;
    }
    if (appt.patient_id !== req.user!.userId && appt.doctor_id !== req.user!.userId) {
      res.status(403).json({ success: false, error: 'Permission denied to delete appointment' });
      return;
    }
    execute('DELETE FROM consultations WHERE appointment_id = ?', [appt.id]);
    execute('DELETE FROM appointments WHERE id = ?', [appt.id]);
    res.json({ success: true, message: 'Appointment deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete appointment' });
  }
});

export default router;

