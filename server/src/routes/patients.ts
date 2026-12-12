import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/auth.js';
import { queryOne, execute } from '../db/helpers.js';

const router = Router();

// Get patient profile
router.get('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const user = queryOne('SELECT id, full_name, email, phone FROM users WHERE id = ?', [userId]);
    const profile = queryOne('SELECT * FROM patient_profiles WHERE user_id = ?', [userId]);

    if (!profile) {
      res.status(404).json({ success: false, error: 'Patient profile not found' });
      return;
    }

    res.json({
      success: true,
      data: {
        id: profile.id,
        userId: profile.user_id,
        fullName: user?.full_name || '',
        phone: user?.phone || '',
        email: user?.email || '',
        dateOfBirth: profile.date_of_birth,
        gender: profile.gender,
        bloodGroup: profile.blood_group,
        preferredLanguage: profile.preferred_language || 'en',
        country: profile.country,
        state: profile.state,
        city: profile.city,
        address: profile.address,
        allergies: JSON.parse(profile.allergies || '[]'),
        chronicConditions: JSON.parse(profile.chronic_conditions || '[]'),
        currentMedications: JSON.parse(profile.current_medications || '[]'),
        previousSurgeries: JSON.parse(profile.previous_surgeries || '[]'),
        previousHospitalizations: JSON.parse(profile.previous_hospitalizations || '[]'),
        familyMedicalHistory: JSON.parse(profile.family_medical_history || '[]'),
        specialNeeds: profile.special_needs,
        emergencyContactName: profile.emergency_contact_name,
        emergencyContactPhone: profile.emergency_contact_phone,
        emergencyContactRelation: profile.emergency_contact_relation,
        createdAt: profile.created_at,
        updatedAt: profile.updated_at,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch patient profile' });
  }
});

// Update patient profile
router.put('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const {
      fullName, phone, dateOfBirth, gender, bloodGroup, preferredLanguage,
      country, state, city, address,
      allergies, chronicConditions, currentMedications,
      previousSurgeries, previousHospitalizations, familyMedicalHistory,
      specialNeeds, emergencyContactName, emergencyContactPhone, emergencyContactRelation
    } = req.body;

    if (fullName) {
      execute('UPDATE users SET full_name = ?, phone = ? WHERE id = ?', [fullName, phone || null, userId]);
    }

    execute(
      `UPDATE patient_profiles SET
        date_of_birth = ?,
        gender = ?,
        blood_group = ?,
        preferred_language = ?,
        country = ?,
        state = ?,
        city = ?,
        address = ?,
        allergies = ?,
        chronic_conditions = ?,
        current_medications = ?,
        previous_surgeries = ?,
        previous_hospitalizations = ?,
        family_medical_history = ?,
        special_needs = ?,
        emergency_contact_name = ?,
        emergency_contact_phone = ?,
        emergency_contact_relation = ?,
        updated_at = datetime('now')
      WHERE user_id = ?`,
      [
        dateOfBirth || null,
        gender || null,
        bloodGroup || null,
        preferredLanguage || 'en',
        country || null,
        state || null,
        city || null,
        address || null,
        JSON.stringify(allergies || []),
        JSON.stringify(chronicConditions || []),
        JSON.stringify(currentMedications || []),
        JSON.stringify(previousSurgeries || []),
        JSON.stringify(previousHospitalizations || []),
        JSON.stringify(familyMedicalHistory || []),
        specialNeeds || null,
        emergencyContactName || null,
        emergencyContactPhone || null,
        emergencyContactRelation || null,
        userId
      ]
    );

    res.json({ success: true, message: 'Profile updated successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update patient profile' });
  }
});

// Get accessibility preferences
router.get('/accessibility', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    let prefs = queryOne('SELECT * FROM accessibility_preferences WHERE user_id = ?', [userId]);
    if (!prefs) {
      execute('INSERT INTO accessibility_preferences (user_id) VALUES (?)', [userId]);
      prefs = queryOne('SELECT * FROM accessibility_preferences WHERE user_id = ?', [userId]);
    }
    res.json({
      success: true,
      data: {
        userId: prefs.user_id,
        interactionMode: prefs.interaction_mode,
        preferredLanguage: prefs.preferred_language,
        enableNavigationAnnouncements: Boolean(prefs.enable_navigation_announcements),
        enableReadAloud: Boolean(prefs.enable_read_aloud),
        fontSize: prefs.font_size,
        highContrast: Boolean(prefs.high_contrast),
        reducedMotion: Boolean(prefs.reduced_motion),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch accessibility preferences' });
  }
});

// Update accessibility preferences
router.put('/accessibility', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const {
      interactionMode, preferredLanguage, enableNavigationAnnouncements,
      enableReadAloud, fontSize, highContrast, reducedMotion
    } = req.body;

    execute(
      `INSERT INTO accessibility_preferences (
        user_id, interaction_mode, preferred_language,
        enable_navigation_announcements, enable_read_aloud, font_size,
        high_contrast, reduced_motion
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        interaction_mode = excluded.interaction_mode,
        preferred_language = excluded.preferred_language,
        enable_navigation_announcements = excluded.enable_navigation_announcements,
        enable_read_aloud = excluded.enable_read_aloud,
        font_size = excluded.font_size,
        high_contrast = excluded.high_contrast,
        reduced_motion = excluded.reduced_motion`,
      [
        userId,
        interactionMode || 'text',
        preferredLanguage || 'en',
        enableNavigationAnnouncements ? 1 : 0,
        enableReadAloud ? 1 : 0,
        fontSize || 'normal',
        highContrast ? 1 : 0,
        reducedMotion ? 1 : 0
      ]
    );

    res.json({ success: true, message: 'Accessibility preferences updated' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update accessibility preferences' });
  }
});

// Get latest patient vitals reading
router.get('/vitals', authenticateToken, (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const latest = queryOne(
      'SELECT * FROM patient_vitals WHERE patient_id = ? ORDER BY recorded_at DESC, rowid DESC LIMIT 1',
      [userId]
    );

    if (!latest) {
      res.json({ success: true, data: null });
      return;
    }

    res.json({
      success: true,
      data: {
        id: latest.id,
        patientId: latest.patient_id,
        bp: latest.bp || '',
        pulse: latest.pulse || '',
        sugar: latest.sugar || '',
        spo2: latest.spo2 || '',
        temp: latest.temp || '',
        recordedAt: latest.recorded_at,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch patient vitals' });
  }
});

// Save a new patient vitals reading
const saveVitalsHandler = (req: Request, res: Response): void => {
  try {
    const userId = req.user!.userId;
    const { bp, pulse, sugar, spo2, temp } = req.body || {};

    const clean = {
      bp: typeof bp === 'string' ? bp.trim().slice(0, 32) : '',
      pulse: typeof pulse === 'string' || typeof pulse === 'number' ? String(pulse).trim().slice(0, 16) : '',
      sugar: typeof sugar === 'string' || typeof sugar === 'number' ? String(sugar).trim().slice(0, 16) : '',
      spo2: typeof spo2 === 'string' || typeof spo2 === 'number' ? String(spo2).trim().slice(0, 16) : '',
      temp: typeof temp === 'string' || typeof temp === 'number' ? String(temp).trim().slice(0, 16) : '',
    };

    if (!clean.bp && !clean.pulse && !clean.sugar && !clean.spo2 && !clean.temp) {
      res.status(400).json({ success: false, error: 'At least one vital measurement is required' });
      return;
    }

    const id = uuidv4();
    const recordedAt = new Date().toISOString();
    execute(
      `INSERT INTO patient_vitals (id, patient_id, bp, pulse, sugar, spo2, temp, recorded_by, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, userId, clean.bp || null, clean.pulse || null, clean.sugar || null, clean.spo2 || null, clean.temp || null, userId, recordedAt]
    );

    res.status(201).json({
      success: true,
      data: {
        id,
        patientId: userId,
        ...clean,
        recordedAt,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to save patient vitals' });
  }
};

router.post('/vitals', authenticateToken, saveVitalsHandler);
router.put('/vitals', authenticateToken, saveVitalsHandler);

export default router;

