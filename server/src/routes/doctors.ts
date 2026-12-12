import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/auth.js';
import { query, queryOne, execute } from '../db/helpers.js';

const router = Router();

// Get current doctor's own profile
router.get('/profile/me', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const d = queryOne(`
      SELECT 
        u.id as user_id, 
        u.full_name, 
        u.email, 
        u.phone,
        dp.id as profile_id,
        dp.specialization,
        dp.license_number,
        dp.clinic_name,
        dp.clinic_address,
        dp.bio,
        dp.experience,
        dp.consultation_fee,
        dp.is_verified,
        dp.available_for_online
      FROM users u
      LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.id = ?
    `, [userId]);

    if (!d) {
      res.status(404).json({ success: false, error: 'Doctor profile not found' });
      return;
    }

    res.json({
      success: true,
      data: {
        id: d.user_id,
        userId: d.user_id,
        fullName: d.full_name,
        email: d.email,
        phone: d.phone,
        specialization: d.specialization || '',
        licenseNumber: d.license_number || '',
        clinicName: d.clinic_name || '',
        clinicAddress: d.clinic_address || '',
        bio: d.bio || '',
        experience: d.experience ?? 0,
        consultationFee: d.consultation_fee ?? 0,
        isVerified: Boolean(d.is_verified),
        availableForOnline: Boolean(d.available_for_online),
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch doctor profile' });
  }
});

// Consultation patient queue (online vs offline)
router.get('/queue', authenticateToken, (req: Request, res: Response): void => {
  try {
    const doctorId = req.user!.userId;
    const queue = query(`
      SELECT 
        a.id as appointment_id,
        a.patient_id,
        u.full_name as patient_name,
        u.phone as patient_phone,
        u.email as patient_email,
        a.date,
        a.time_slot,
        a.consultation_type,
        a.status,
        a.symptoms,
        pp.blood_group,
        pp.date_of_birth
      FROM appointments a
      JOIN users u ON a.patient_id = u.id
      LEFT JOIN patient_profiles pp ON pp.user_id = u.id
      WHERE a.doctor_id = ? AND a.status IN ('confirmed', 'pending', 'in_progress')
      ORDER BY a.date ASC, a.time_slot ASC
    `, [doctorId]);

    // Format results with clear online vs offline status (real DB appointments only)
    const formatted = queue.map(q => ({
      appointmentId: q.appointment_id,
      patientId: q.patient_id,
      patientName: q.patient_name || 'Patient',
      patientPhone: q.patient_phone || '',
      patientEmail: q.patient_email,
      date: q.date,
      timeSlot: q.time_slot || '',
      consultationType: q.consultation_type === 'online' ? 'Online' : 'Offline (In-Clinic)',
      isOnline: q.consultation_type === 'online',
      status: q.status,
      symptoms: q.symptoms || 'General clinical review',
      bloodGroup: q.blood_group || 'Not specified',
    }));

    res.json({ success: true, data: formatted });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch consultation queue' });
  }
});

// Attended patients history with date graph data
router.get('/attendance-stats', authenticateToken, (req: Request, res: Response): void => {
  try {
    const doctorId = req.user!.userId;
    const history = [];

    // Past 7 days
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

      const onlineRes = queryOne(`
        SELECT COUNT(*) as count FROM appointments 
        WHERE doctor_id = ? AND date = ? AND status = 'completed' AND consultation_type = 'online'
      `, [doctorId, dateStr]);
      const offlineRes = queryOne(`
        SELECT COUNT(*) as count FROM appointments 
        WHERE doctor_id = ? AND date = ? AND status = 'completed' AND consultation_type != 'online'
      `, [doctorId, dateStr]);

      const online = Number(onlineRes?.count || 0);
      const offline = Number(offlineRes?.count || 0);
      const count = online + offline;

      history.push({
        date: dateStr,
        label: dayLabel,
        totalAttended: count,
        online,
        offline
      });
    }

    res.json({ success: true, data: history });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch attendance history stats' });
  }
});

// List doctors (public or authenticated)
router.get('/', (_req: Request, res: Response): void => {
  try {
    const doctors = query(`
      SELECT 
        u.id as user_id, 
        u.full_name, 
        u.email, 
        u.phone,
        dp.id as profile_id,
        dp.specialization,
        dp.license_number,
        dp.clinic_name,
        dp.clinic_address,
        dp.bio,
        dp.experience,
        dp.consultation_fee,
        dp.is_verified,
        dp.available_for_online
      FROM users u
      JOIN doctor_profiles dp ON dp.user_id = u.id
      ORDER BY dp.experience DESC, u.full_name ASC
    `);

    res.json({
      success: true,
      data: doctors.map(d => ({
        id: d.user_id,
        userId: d.user_id,
        fullName: d.full_name,
        email: d.email,
        phone: d.phone,
        specialization: d.specialization,
        licenseNumber: d.license_number,
        clinicName: d.clinic_name,
        clinicAddress: d.clinic_address,
        bio: d.bio,
        experience: d.experience || 5,
        consultationFee: d.consultation_fee || 500,
        isVerified: Boolean(d.is_verified),
        availableForOnline: Boolean(d.available_for_online),
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch doctors list' });
  }
});

// Update doctor profile (doctor only)
router.put('/profile', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const {
      fullName,
      phone,
      specialization,
      licenseNumber,
      clinicName,
      clinicAddress,
      bio,
      experience,
      consultationFee,
      availableForOnline,
    } = req.body;

    if (fullName !== undefined || phone !== undefined) {
      execute(
        `UPDATE users SET
          full_name = COALESCE(?, full_name),
          phone = COALESCE(?, phone),
          updated_at = datetime('now')
        WHERE id = ?`,
        [fullName?.trim() || null, phone ?? null, userId]
      );
    }

    execute(
      `UPDATE doctor_profiles SET
        specialization = COALESCE(?, specialization),
        license_number = COALESCE(?, license_number),
        clinic_name = COALESCE(?, clinic_name),
        clinic_address = COALESCE(?, clinic_address),
        bio = COALESCE(?, bio),
        experience = COALESCE(?, experience),
        consultation_fee = COALESCE(?, consultation_fee),
        available_for_online = COALESCE(?, available_for_online),
        updated_at = datetime('now')
      WHERE user_id = ?`,
      [
        specialization ?? null,
        licenseNumber ?? null,
        clinicName ?? null,
        clinicAddress ?? null,
        bio ?? null,
        experience ?? null,
        consultationFee ?? null,
        availableForOnline !== undefined ? (availableForOnline ? 1 : 0) : null,
        userId
      ]
    );

    res.json({ success: true, message: 'Doctor profile updated' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update doctor profile' });
  }
});

// Get availability
router.get('/availability/me', authenticateToken, (req: Request, res: Response): void => {
  try {
    const slots = query('SELECT * FROM doctor_availability WHERE doctor_id = ? AND is_active = 1', [req.user!.userId]);
    res.json({ success: true, data: slots });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to get availability' });
  }
});

// Set availability slot (upsert per day of week, doctor only)
router.post('/availability', authenticateToken, (req: Request, res: Response): void => {
  try {
    if (!req.user!.roles.includes('doctor')) {
      res.status(403).json({ success: false, error: 'Only doctors can manage consultation availability' });
      return;
    }

    const { dayOfWeek, startTime, endTime, slotDuration } = req.body;
    const dayNum = Number(dayOfWeek);
    if (!Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6) {
      res.status(400).json({ success: false, error: 'dayOfWeek must be an integer between 0 and 6' });
      return;
    }

    const existing = queryOne(
      'SELECT id FROM doctor_availability WHERE doctor_id = ? AND day_of_week = ?',
      [req.user!.userId, dayNum]
    );
    if (existing) {
      execute(
        `UPDATE doctor_availability
         SET start_time = ?, end_time = ?, slot_duration = ?, is_active = 1
         WHERE id = ?`,
        [startTime || '09:00', endTime || '17:00', slotDuration || 30, existing.id]
      );
      res.status(200).json({ success: true, data: { id: existing.id } });
      return;
    }

    const id = uuidv4();
    execute(
      `INSERT INTO doctor_availability (id, doctor_id, day_of_week, start_time, end_time, slot_duration, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [id, req.user!.userId, dayNum, startTime || '09:00', endTime || '17:00', slotDuration || 30]
    );
    res.status(201).json({ success: true, data: { id } });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to set availability' });
  }
});

// Get specific doctor (must remain after static GET routes)
router.get('/:id', (req: Request, res: Response): void => {
  try {
    const d = queryOne(`
      SELECT 
        u.id as user_id, 
        u.full_name, 
        u.email, 
        u.phone,
        dp.id as profile_id,
        dp.specialization,
        dp.license_number,
        dp.clinic_name,
        dp.clinic_address,
        dp.bio,
        dp.experience,
        dp.consultation_fee,
        dp.is_verified,
        dp.available_for_online
      FROM users u
      JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.id = ?
    `, [req.params.id]);

    if (!d) {
      res.status(404).json({ success: false, error: 'Doctor not found' });
      return;
    }

    res.json({
      success: true,
      data: {
        id: d.user_id,
        userId: d.user_id,
        fullName: d.full_name,
        email: d.email,
        phone: d.phone,
        specialization: d.specialization,
        licenseNumber: d.license_number,
        clinicName: d.clinic_name,
        clinicAddress: d.clinic_address,
        bio: d.bio,
        experience: d.experience || 5,
        consultationFee: d.consultation_fee || 500,
        isVerified: Boolean(d.is_verified),
        availableForOnline: Boolean(d.available_for_online),
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch doctor profile' });
  }
});

export default router;

