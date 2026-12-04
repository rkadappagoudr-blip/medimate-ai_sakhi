import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/auth.js';
import { query, queryOne, execute } from '../db/helpers.js';

const router = Router();

// Add medication
router.post('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { name, dosage, frequency, scheduledTimes, startDate, endDate, prescribedBy, instructions, reminderEnabled } = req.body;
    if (!name || !dosage) {
      res.status(400).json({ success: false, error: 'Name and dosage are required' });
      return;
    }

    const id = uuidv4();
    const patientId = req.user!.userId;

    execute(
      `INSERT INTO medications (id, patient_id, name, dosage, frequency, scheduled_times, start_date, end_date, prescribed_by, instructions, reminder_enabled, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        patientId,
        name,
        dosage,
        frequency || 'once_daily',
        JSON.stringify(scheduledTimes || ['09:00']),
        startDate || new Date().toISOString().split('T')[0],
        endDate || null,
        prescribedBy || null,
        instructions || null,
        reminderEnabled !== false ? 1 : 0
      ]
    );

    res.status(201).json({ success: true, data: { id, name, dosage } });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to add medication' });
  }
});

// List medications
router.get('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const patientId = req.user!.userId;
    const meds = query('SELECT * FROM medications WHERE patient_id = ? ORDER BY is_active DESC, created_at DESC', [patientId]);

    res.json({
      success: true,
      data: meds.map(m => ({
        id: m.id,
        patientId: m.patient_id,
        name: m.name,
        dosage: m.dosage,
        frequency: m.frequency,
        scheduledTimes: JSON.parse(m.scheduled_times || '[]'),
        startDate: m.start_date,
        endDate: m.end_date,
        prescribedBy: m.prescribed_by,
        instructions: m.instructions,
        reminderEnabled: Boolean(m.reminder_enabled),
        isActive: Boolean(m.is_active),
        createdAt: m.created_at,
        updatedAt: m.updated_at,
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to list medications' });
  }
});

// Today's schedule
router.get('/today', authenticateToken, (req: Request, res: Response): void => {
  try {
    const patientId = req.user!.userId;
    const todayStr = new Date().toISOString().split('T')[0];

    const activeMeds = query('SELECT * FROM medications WHERE patient_id = ? AND is_active = 1', [patientId]);
    const events = query('SELECT * FROM medication_events WHERE scheduled_date = ?', [todayStr]);

    const schedule: any[] = [];

    activeMeds.forEach(med => {
      const times: string[] = JSON.parse(med.scheduled_times || '["09:00"]');
      times.forEach(t => {
        const ev = events.find(e => e.medication_id === med.id && e.scheduled_time === t);
        schedule.push({
          medicationId: med.id,
          name: med.name,
          dosage: med.dosage,
          scheduledTime: t,
          scheduledDate: todayStr,
          status: ev ? ev.status : 'pending',
          takenAt: ev ? ev.taken_at : null,
          eventId: ev ? ev.id : null,
          instructions: med.instructions
        });
      });
    });

    schedule.sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

    res.json({ success: true, data: schedule });
  } catch (error) {
    res.status(500).json({ success: false, error: "Failed to get today's schedule" });
  }
});

// Update medication
router.put('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const existing = queryOne('SELECT * FROM medications WHERE id = ? AND patient_id = ?', [req.params.id, req.user!.userId]);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Medication not found or permission denied' });
      return;
    }

    const { name, dosage, frequency, scheduledTimes, startDate, endDate, instructions, reminderEnabled, isActive } = req.body;
    execute(
      `UPDATE medications SET
        name = COALESCE(?, name),
        dosage = COALESCE(?, dosage),
        frequency = COALESCE(?, frequency),
        scheduled_times = COALESCE(?, scheduled_times),
        start_date = COALESCE(?, start_date),
        end_date = COALESCE(?, end_date),
        instructions = COALESCE(?, instructions),
        reminder_enabled = COALESCE(?, reminder_enabled),
        is_active = COALESCE(?, is_active),
        updated_at = datetime('now')
      WHERE id = ? AND patient_id = ?`,
      [
        name ?? null,
        dosage ?? null,
        frequency ?? null,
        scheduledTimes ? JSON.stringify(scheduledTimes) : null,
        startDate ?? null,
        endDate ?? null,
        instructions ?? null,
        reminderEnabled !== undefined ? (reminderEnabled ? 1 : 0) : null,
        isActive !== undefined ? (isActive ? 1 : 0) : null,
        req.params.id,
        req.user!.userId
      ]
    );

    res.json({ success: true, message: 'Medication updated' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update medication' });
  }
});

// Record event (taken, skipped, missed)
router.post('/:id/events', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { status, scheduledTime, notes } = req.body;
    const medicationId = req.params.id;
    const med = queryOne('SELECT * FROM medications WHERE id = ?', [medicationId]);
    if (!med) {
      res.status(404).json({ success: false, error: 'Medication not found' });
      return;
    }

    if (med.patient_id !== req.user!.userId) {
      const guardianRel = queryOne(
        `SELECT id FROM guardian_relationships WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
        [med.patient_id, req.user!.userId]
      );
      if (!guardianRel) {
        res.status(403).json({ success: false, error: 'Permission denied for this medication' });
        return;
      }
    }

    if (!['taken', 'skipped', 'missed', 'pending'].includes(status) || !scheduledTime) {
      res.status(400).json({ success: false, error: 'Valid status and scheduledTime are required' });
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];

    const existing = queryOne(
      'SELECT id FROM medication_events WHERE medication_id = ? AND scheduled_date = ? AND scheduled_time = ?',
      [medicationId, todayStr, scheduledTime]
    );

    if (existing) {
      execute(
        `UPDATE medication_events SET status = ?, taken_at = ?, notes = ? WHERE id = ?`,
        [status, status === 'taken' ? new Date().toISOString() : null, notes || null, existing.id]
      );
    } else {
      const eventId = uuidv4();
      execute(
        `INSERT INTO medication_events (id, medication_id, scheduled_time, scheduled_date, status, taken_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [eventId, medicationId, scheduledTime, todayStr, status, status === 'taken' ? new Date().toISOString() : null, notes || null]
      );
    }

    res.json({ success: true, message: 'Medication dose recorded' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to record event' });
  }
});

// Delete medication
router.delete('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const med = queryOne('SELECT * FROM medications WHERE id = ? AND patient_id = ?', [req.params.id, req.user!.userId]);
    if (!med) {
      res.status(404).json({ success: false, error: 'Medication not found or permission denied' });
      return;
    }
    execute('DELETE FROM medication_events WHERE medication_id = ?', [med.id]);
    execute('DELETE FROM medications WHERE id = ?', [med.id]);
    res.json({ success: true, message: 'Medication deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete medication' });
  }
});

export default router;

