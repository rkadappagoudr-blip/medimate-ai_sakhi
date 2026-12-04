import { Router, Request, Response } from 'express';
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

export default router;

