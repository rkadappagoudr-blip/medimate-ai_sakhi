import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/auth.js';
import { query, queryOne, execute } from '../db/helpers.js';

const router = Router();

// Create consultation and prescription (Doctor only)
router.post('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    if (!req.user!.roles.includes('doctor')) {
      res.status(403).json({ success: false, error: 'Only verified doctors can record clinical consultations' });
      return;
    }

    const { appointmentId, patientId, notes, diagnosis, assessment, followUpDate, followUpInstructions, medications } = req.body;
    if (!appointmentId || !patientId) {
      res.status(400).json({ success: false, error: 'Appointment ID and patient ID are required' });
      return;
    }

    const appt = queryOne('SELECT * FROM appointments WHERE id = ?', [appointmentId]);
    if (!appt) {
      res.status(404).json({ success: false, error: 'Referenced appointment was not found' });
      return;
    }

    const doctorId = req.user!.userId;
    if (appt.doctor_id !== doctorId) {
      res.status(403).json({ success: false, error: 'Only the assigned doctor can record this consultation' });
      return;
    }

    const consultationId = uuidv4();
    execute(
      `INSERT INTO consultations (id, appointment_id, doctor_id, patient_id, notes, diagnosis, assessment, follow_up_date, follow_up_instructions)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [consultationId, appointmentId, doctorId, patientId, notes || null, diagnosis || null, assessment || null, followUpDate || null, followUpInstructions || null]
    );

    // Update appointment status to completed
    execute("UPDATE appointments SET status = 'completed', follow_up_instructions = ? WHERE id = ?", [followUpInstructions || null, appointmentId]);

    // Notify patient about completed consultation update
    const doc = queryOne('SELECT full_name FROM users WHERE id = ?', [doctorId]);
    const docName = doc?.full_name || 'Your physician';
    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, related_id)
       VALUES (?, ?, 'general', 'Doctor Consultation Completed', ?, ?)`,
      [
        uuidv4(),
        patientId,
        `${docName} has recorded consultation notes${diagnosis ? ` (${diagnosis})` : ''}${medications?.length ? ' and issued a prescription' : ''}.`,
        consultationId,
      ]
    );

    // Issue prescription if medications provided
    if (medications && Array.isArray(medications) && medications.length > 0) {
      const prescriptionId = uuidv4();
      execute(
        `INSERT INTO prescriptions (id, consultation_id, doctor_id, patient_id, medications, notes)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [prescriptionId, consultationId, doctorId, patientId, JSON.stringify(medications), notes || null]
      );
    }

    res.status(201).json({
      success: true,
      data: { consultationId }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to record consultation' });
  }
});

// Get consultation by appointment (authorized for patient, assigned doctor, or accepted guardian)
router.get('/appointment/:appointmentId', authenticateToken, (req: Request, res: Response): void => {
  try {
    const appt = queryOne('SELECT id, patient_id, doctor_id FROM appointments WHERE id = ?', [
      req.params.appointmentId,
    ]);
    const cons = queryOne('SELECT * FROM consultations WHERE appointment_id = ?', [req.params.appointmentId]);

    const patientId = cons?.patient_id || appt?.patient_id;
    const doctorId = cons?.doctor_id || appt?.doctor_id;
    if (patientId || doctorId) {
      const uid = req.user!.userId;
      const isParticipant = uid === patientId || uid === doctorId;
      const isGuardian = patientId
        ? Boolean(
            queryOne(
              `SELECT id FROM guardian_relationships
               WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
              [patientId, uid]
            )
          )
        : false;
      if (!isParticipant && !isGuardian) {
        res.status(403).json({ success: false, error: 'Access denied to this consultation' });
        return;
      }
    }

    if (!cons) {
      res.json({ success: true, data: null });
      return;
    }

    const pres = queryOne('SELECT * FROM prescriptions WHERE consultation_id = ?', [cons.id]);

    res.json({
      success: true,
      data: {
        ...cons,
        prescription: pres ? { ...pres, medications: JSON.parse(pres.medications || '[]') } : null
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch consultation' });
  }
});

// Patient sends health update / records to a doctor
router.post('/send-to-doctor', authenticateToken, (req: Request, res: Response): void => {
  try {
    const patientId = req.user!.userId;
    const { doctorId, message, includeVitals, includeReports } = req.body;

    if (!doctorId || !message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ success: false, error: 'Doctor ID and message are required' });
      return;
    }

    const doctor = queryOne('SELECT id FROM users WHERE id = ?', [doctorId]);
    if (!doctor) {
      res.status(404).json({ success: false, error: 'Target doctor was not found' });
      return;
    }

    const patient = queryOne('SELECT full_name, email, phone FROM users WHERE id = ?', [patientId]);
    const patientName = patient?.full_name || 'Patient';

    const attachments: string[] = [];
    if (includeVitals) {
      const latestVitals = queryOne(
        'SELECT bp, pulse, sugar, spo2, temp, recorded_at FROM patient_vitals WHERE patient_id = ? ORDER BY recorded_at DESC, rowid DESC LIMIT 1',
        [patientId]
      );
      if (latestVitals) {
        const parts = [
          latestVitals.bp ? `BP ${latestVitals.bp}` : null,
          latestVitals.pulse ? `HR ${latestVitals.pulse} BPM` : null,
          latestVitals.sugar ? `Glucose ${latestVitals.sugar} mg/dL` : null,
          latestVitals.spo2 ? `SpO2 ${latestVitals.spo2}%` : null,
          latestVitals.temp ? `Temp ${latestVitals.temp}°F` : null,
        ].filter(Boolean);
        attachments.push(parts.length > 0 ? `[Latest Vitals: ${parts.join(', ')}]` : '[Latest Vitals Attached]');
      } else {
        attachments.push('[No recorded vitals yet]');
      }
    }

    if (includeReports) {
      const recentReports = query(
        'SELECT report_name, report_date FROM medical_reports WHERE patient_id = ? ORDER BY created_at DESC LIMIT 3',
        [patientId]
      );
      if (recentReports.length > 0) {
        attachments.push(
          `[Recent Reports: ${recentReports.map(r => `${r.report_name} (${r.report_date || 'undated'})`).join('; ')}]`
        );
      } else {
        attachments.push('[No uploaded diagnostic reports]');
      }
    }

    // Insert high-priority notification for doctor
    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, is_read)
       VALUES (?, ?, 'patient_update', ?, ?, 0)`,
      [
        uuidv4(),
        doctorId,
        `Clinical Update from ${patientName}`,
        `${patientName} sent a direct update: "${message.trim()}"${attachments.length > 0 ? ' ' + attachments.join(' ') : ''}`
      ]
    );

    res.json({
      success: true,
      message: 'Health update and clinical records successfully sent to the doctor.'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to send update to doctor' });
  }
});

export default router;

