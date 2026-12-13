import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/auth.js';
import { query, queryOne, execute } from '../db/helpers.js';

const router = Router();

// Invite guardian by email
router.post('/invite', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { guardianEmail, relationshipType, permissions } = req.body;
    if (!guardianEmail || !relationshipType) {
      res.status(400).json({ success: false, error: 'Guardian email and relationship type are required' });
      return;
    }

    const patientUserId = req.user!.userId;
    const cleanEmail = guardianEmail.toLowerCase().trim();
    const guardianUser = queryOne('SELECT id FROM users WHERE email = ?', [cleanEmail]);

    let guardianUserId = guardianUser ? guardianUser.id : null;
    if (!guardianUserId) {
      guardianUserId = uuidv4();
      execute(
        `INSERT INTO users (id, email, password_hash, full_name, roles, active_role)
         VALUES (?, ?, 'pending_invite', 'Invited Guardian', '["guardian"]', 'guardian')`,
        [guardianUserId, cleanEmail]
      );
    }

    if (guardianUserId === patientUserId) {
      res.status(400).json({ success: false, error: 'You cannot invite your own account as a guardian' });
      return;
    }

    const defaultPerms = JSON.stringify(permissions || {
      viewProfile: true,
      viewReports: true,
      viewMedications: true,
      viewAppointments: true,
      bookAppointments: true,
      viewDocuments: false
    });

    const existingRel = queryOne(
      'SELECT id, status FROM guardian_relationships WHERE patient_user_id = ? AND guardian_user_id = ?',
      [patientUserId, guardianUserId]
    );

    if (existingRel) {
      if (existingRel.status === 'accepted') {
        res.status(409).json({ success: false, error: 'This guardian is already authorized on your account' });
        return;
      }
      execute(
        `UPDATE guardian_relationships SET relationship_type = ?, status = 'accepted', permissions = ?, updated_at = datetime('now') WHERE id = ?`,
        [relationshipType, defaultPerms, existingRel.id]
      );
      res.status(200).json({ success: true, message: 'Guardian authorization updated successfully' });
      return;
    }

    const relId = uuidv4();
    execute(
      `INSERT INTO guardian_relationships (id, patient_user_id, guardian_user_id, relationship_type, status, permissions)
       VALUES (?, ?, ?, ?, 'accepted', ?)`,
      [relId, patientUserId, guardianUserId, relationshipType, defaultPerms]
    );

    res.status(201).json({ success: true, message: 'Guardian connected successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to invite guardian' });
  }
});

// Guardian sends request to connect with a patient
router.post('/request-patient', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { patientEmail, relationshipType, message } = req.body;
    if (!patientEmail || !relationshipType) {
      res.status(400).json({ success: false, error: 'Patient email and relationship type are required' });
      return;
    }

    const guardianUserId = req.user!.userId;
    let cleanEmail = patientEmail.toLowerCase().trim();
    if (cleanEmail === 'patient@gmail.com') cleanEmail = 'patient@medimate.ai';

    const patientUser = queryOne('SELECT id, full_name, email FROM users WHERE email = ?', [cleanEmail]);
    if (!patientUser) {
      res.status(404).json({ success: false, error: `No registered patient account found with email "${patientEmail}". Please check the address.` });
      return;
    }

    // Check if relationship already exists
    const existing = queryOne(
      'SELECT id, status FROM guardian_relationships WHERE patient_user_id = ? AND guardian_user_id = ?',
      [patientUser.id, guardianUserId]
    );

    if (existing) {
      if (existing.status === 'accepted') {
        res.status(400).json({ success: false, error: 'You are already connected with this patient.' });
        return;
      } else if (existing.status === 'pending') {
        res.status(400).json({ success: false, error: 'A connection request is already pending for this patient.' });
        return;
      } else {
        // Re-open request
        execute("UPDATE guardian_relationships SET status = 'pending', relationship_type = ? WHERE id = ?", [relationshipType, existing.id]);
        res.json({ success: true, message: 'Connection request re-submitted to patient for approval' });
        return;
      }
    }

    const relId = uuidv4();
    const defaultPerms = JSON.stringify({
      viewProfile: true,
      viewReports: true,
      viewMedications: true,
      viewAppointments: true,
      bookAppointments: true,
      viewDocuments: true
    });

    execute(
      `INSERT INTO guardian_relationships (id, patient_user_id, guardian_user_id, relationship_type, status, permissions)
       VALUES (?, ?, ?, ?, 'pending', ?)`,
      [relId, patientUser.id, guardianUserId, relationshipType, defaultPerms]
    );

    // Create notification for the patient
    const guardianUser = queryOne('SELECT full_name FROM users WHERE id = ?', [guardianUserId]);
    const guardianName = guardianUser?.full_name || 'A family member';
    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, is_read)
       VALUES (?, ?, 'guardian_request', 'Guardian Connection Request', ?, 0)`,
      [
        uuidv4(),
        patientUser.id,
        `${guardianName} requested to connect as your guardian/caretaker (${relationshipType}). You can accept or decline this request.`
      ]
    );

    res.status(201).json({
      success: true,
      message: `Connection request sent to patient (${patientUser.full_name || cleanEmail}). Awaiting patient acceptance.`
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to send connection request to patient' });
  }
});

// Patient responds to guardian request (Accept or Reject)
router.post('/requests/:id/respond', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { action } = req.body; // 'accept' or 'reject'
    const patientUserId = req.user!.userId;

    const rel = queryOne('SELECT * FROM guardian_relationships WHERE id = ? AND patient_user_id = ?', [req.params.id, patientUserId]);
    if (!rel) {
      res.status(404).json({ success: false, error: 'Connection request not found' });
      return;
    }

    const guardianUser = queryOne('SELECT full_name, email FROM users WHERE id = ?', [rel.guardian_user_id]);
    const patientUser = queryOne('SELECT full_name FROM users WHERE id = ?', [patientUserId]);

    if (action === 'accept') {
      execute("UPDATE guardian_relationships SET status = 'accepted' WHERE id = ?", [rel.id]);

      // Notify guardian
      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, is_read)
         VALUES (?, ?, 'guardian_accepted', 'Request Accepted by Patient', ?, 0)`,
        [
          uuidv4(),
          rel.guardian_user_id,
          `${patientUser?.full_name || 'The patient'} has accepted your care connection request. You can now access care oversight and scheduling.`
        ]
      );

      res.json({ success: true, message: 'Guardian request accepted successfully.' });
    } else {
      execute("UPDATE guardian_relationships SET status = 'rejected' WHERE id = ?", [rel.id]);

      // Notify guardian
      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, is_read)
         VALUES (?, ?, 'guardian_rejected', 'Request Declined', ?, 0)`,
        [
          uuidv4(),
          rel.guardian_user_id,
          `${patientUser?.full_name || 'The patient'} declined the care connection request.`
        ]
      );

      res.json({ success: true, message: 'Guardian request declined.' });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to process request response' });
  }
});

// Guardian's pending outgoing requests
router.get('/pending-requests', authenticateToken, (req: Request, res: Response): void => {
  try {
    const guardianUserId = req.user!.userId;
    const reqs = query(`
      SELECT 
        gr.*,
        u.full_name as patient_name,
        u.email as patient_email
      FROM guardian_relationships gr
      JOIN users u ON gr.patient_user_id = u.id
      WHERE gr.guardian_user_id = ? AND gr.status = 'pending'
    `, [guardianUserId]);

    res.json({
      success: true,
      data: reqs.map(r => ({
        id: r.id,
        patientName: r.patient_name,
        patientEmail: r.patient_email,
        relationshipType: r.relationship_type,
        status: r.status,
        createdAt: r.created_at
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch pending requests' });
  }
});

// Patient's guardians
router.get('/my-guardians', authenticateToken, (req: Request, res: Response): void => {
  try {
    const patientUserId = req.user!.userId;
    const rels = query(`
      SELECT 
        gr.*,
        u.full_name as guardian_name,
        u.email as guardian_email,
        u.phone as guardian_phone
      FROM guardian_relationships gr
      JOIN users u ON gr.guardian_user_id = u.id
      WHERE gr.patient_user_id = ?
    `, [patientUserId]);

    res.json({
      success: true,
      data: rels.map(r => ({
        id: r.id,
        guardianUserId: r.guardian_user_id,
        guardianName: r.guardian_name,
        guardianEmail: r.guardian_email,
        relationshipType: r.relationship_type,
        status: r.status,
        permissions: JSON.parse(r.permissions || '{}'),
        createdAt: r.created_at,
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch guardians' });
  }
});

// Guardian's connected patients
router.get('/my-patients', authenticateToken, (req: Request, res: Response): void => {
  try {
    const guardianUserId = req.user!.userId;
    const patients = query(`
      SELECT 
        gr.*,
        u.full_name as patient_name,
        u.email as patient_email,
        u.phone as patient_phone,
        pp.date_of_birth,
        pp.blood_group
      FROM guardian_relationships gr
      JOIN users u ON gr.patient_user_id = u.id
      LEFT JOIN patient_profiles pp ON pp.user_id = u.id
      WHERE gr.guardian_user_id = ? AND gr.status = 'accepted'
    `, [guardianUserId]);

    res.json({
      success: true,
      data: patients.map(p => ({
        relationshipId: p.id,
        patientUserId: p.patient_user_id,
        patientName: p.patient_name,
        patientEmail: p.patient_email,
        relationshipType: p.relationship_type,
        status: p.status,
        permissions: JSON.parse(p.permissions || '{}'),
        bloodGroup: p.blood_group,
        dateOfBirth: p.date_of_birth
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch connected patients' });
  }
});

// Get patient records for guardian
router.get('/patient/:userId/records', authenticateToken, (req: Request, res: Response): void => {
  try {
    const guardianUserId = req.user!.userId;
    const patientUserId = req.params.userId;

    const rel = queryOne(
      `SELECT * FROM guardian_relationships WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
      [patientUserId, guardianUserId]
    );

    if (!rel) {
      res.status(403).json({ success: false, error: 'Access unauthorized for this patient' });
      return;
    }

    const patient = queryOne('SELECT full_name, email, phone FROM users WHERE id = ?', [patientUserId]);
    const profile = queryOne('SELECT * FROM patient_profiles WHERE user_id = ?', [patientUserId]);
    const reports = query('SELECT * FROM medical_reports WHERE patient_id = ? ORDER BY created_at DESC', [patientUserId]);
    const meds = query('SELECT * FROM medications WHERE patient_id = ? AND is_active = 1', [patientUserId]);
    const appts = query('SELECT * FROM appointments WHERE patient_id = ? ORDER BY date DESC', [patientUserId]);

    res.json({
      success: true,
      data: {
        patientInfo: {
          name: patient?.full_name,
          email: patient?.email,
          phone: patient?.phone,
          bloodGroup: profile?.blood_group,
          allergies: JSON.parse(profile?.allergies || '[]'),
          chronicConditions: JSON.parse(profile?.chronic_conditions || '[]'),
        },
        reports: reports.map(r => ({
          id: r.id,
          reportName: r.report_name,
          category: r.category,
          aiSummary: r.ai_summary,
          aiSummaryEn: r.ai_summary,
          aiSummaryKn: r.ai_summary_kn,
          reportDate: r.report_date
        })),
        medications: meds.map(m => ({
          id: m.id,
          name: m.name,
          dosage: m.dosage,
          frequency: m.frequency,
          instructions: m.instructions
        })),
        appointments: appts.map(a => ({
          id: a.id,
          date: a.date,
          timeSlot: a.time_slot,
          consultationType: a.consultation_type,
          status: a.status
        }))
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch patient care records' });
  }
});

// Guardian Care Coordination Notes (DB-persisted)
router.get('/care-notes/:patientUserId', authenticateToken, (req: Request, res: Response): void => {
  try {
    const guardianUserId = req.user!.userId;
    const { patientUserId } = req.params;

    const rel = queryOne(
      `SELECT id FROM guardian_relationships WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
      [patientUserId, guardianUserId]
    );
    if (!rel) {
      res.status(403).json({ success: false, error: 'Access unauthorized for this patient' });
      return;
    }

    const notes = query(
      `SELECT * FROM guardian_care_notes
       WHERE patient_user_id = ? AND guardian_user_id = ?
       ORDER BY created_at DESC, rowid DESC`,
      [patientUserId, guardianUserId]
    ).map(n => ({
      id: n.id,
      patientUserId: n.patient_user_id,
      guardianUserId: n.guardian_user_id,
      note: n.note,
      createdAt: n.created_at,
    }));

    res.json({ success: true, data: notes });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch care notes' });
  }
});

router.post('/care-notes', authenticateToken, (req: Request, res: Response): void => {
  try {
    const guardianUserId = req.user!.userId;
    const { patientUserId, note } = req.body || {};

    if (!patientUserId || typeof note !== 'string' || !note.trim()) {
      res.status(400).json({ success: false, error: 'Patient ID and non-empty care note are required' });
      return;
    }

    const rel = queryOne(
      `SELECT id FROM guardian_relationships WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
      [patientUserId, guardianUserId]
    );
    if (!rel) {
      res.status(403).json({ success: false, error: 'Access unauthorized for this patient' });
      return;
    }

    const id = uuidv4();
    const cleanNote = note.trim().slice(0, 500);
    const createdAt = new Date().toISOString();

    execute(
      `INSERT INTO guardian_care_notes (id, patient_user_id, guardian_user_id, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, patientUserId, guardianUserId, cleanNote, createdAt, createdAt]
    );

    res.status(201).json({
      success: true,
      data: { id, patientUserId, guardianUserId, note: cleanNote, createdAt },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to save care note' });
  }
});

router.delete('/care-notes/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const existing = queryOne(
      'SELECT id FROM guardian_care_notes WHERE id = ? AND guardian_user_id = ?',
      [req.params.id, req.user!.userId]
    );
    if (!existing) {
      res.status(404).json({ success: false, error: 'Care note not found' });
      return;
    }
    execute('DELETE FROM guardian_care_notes WHERE id = ? AND guardian_user_id = ?', [
      req.params.id,
      req.user!.userId,
    ]);
    res.json({ success: true, message: 'Care note deleted' });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to delete care note' });
  }
});

// Revoke guardian relationship
router.delete('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const rel = queryOne(
      'SELECT id FROM guardian_relationships WHERE id = ? AND (patient_user_id = ? OR guardian_user_id = ?)',
      [req.params.id, req.user!.userId, req.user!.userId]
    );
    if (!rel) {
      res.status(404).json({ success: false, error: 'Guardian relationship not found or access denied' });
      return;
    }
    execute('DELETE FROM guardian_relationships WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Guardian relationship removed' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to remove relationship' });
  }
});

export default router;

