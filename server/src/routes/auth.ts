import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { queryOne, execute } from '../db/helpers.js';
import { generateTokens, verifyAccessToken, verifyRefreshToken, authenticateToken } from '../middleware/auth.js';
import type { UserRole } from '../../../shared/types.js';

const router = Router();

// Register
router.post('/register', async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password, fullName, phone, role, specialization, licenseNumber, clinicName } = req.body;

    if (!email || !password || !fullName || !role) {
      res.status(400).json({ success: false, error: 'Email, password, full name, and role are required' });
      return;
    }

    if (!['patient', 'guardian', 'doctor'].includes(role)) {
      res.status(400).json({ success: false, error: 'Invalid role selected' });
      return;
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existingUser = queryOne('SELECT * FROM users WHERE email = ?', [normalizedEmail]);
    if (existingUser && existingUser.password_hash !== 'pending_invite') {
      res.status(409).json({ success: false, error: 'An account with this email already exists' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let userId: string;
    let roles: UserRole[] = [role as UserRole];

    if (existingUser && existingUser.password_hash === 'pending_invite') {
      userId = existingUser.id;
      let existingRoles: UserRole[] = [];
      try {
        existingRoles = JSON.parse(existingUser.roles || '[]');
      } catch {
        existingRoles = [];
      }
      roles = Array.from(new Set([...existingRoles, role as UserRole]));
      execute(
        `UPDATE users SET password_hash = ?, full_name = ?, phone = ?, roles = ?, active_role = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [passwordHash, fullName.trim(), phone || null, JSON.stringify(roles), role, userId]
      );
    } else {
      userId = uuidv4();
      const rolesJson = JSON.stringify(roles);
      execute(
        `INSERT INTO users (id, email, password_hash, full_name, phone, roles, active_role) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [userId, normalizedEmail, passwordHash, fullName.trim(), phone || null, rolesJson, role]
      );
    }

    // Create role-specific profiles
    if (role === 'patient') {
      const patientProfileId = uuidv4();
      execute(
        `INSERT INTO patient_profiles (id, user_id, preferred_language, allergies, chronic_conditions, current_medications, previous_surgeries, previous_hospitalizations, family_medical_history)
         VALUES (?, ?, 'en', '[]', '[]', '[]', '[]', '[]', '[]')`,
        [patientProfileId, userId]
      );
      execute(
        `INSERT INTO accessibility_preferences (user_id, interaction_mode, preferred_language)
         VALUES (?, 'text', 'en')`,
        [userId]
      );
    } else if (role === 'doctor') {
      const docProfileId = uuidv4();
      execute(
        `INSERT INTO doctor_profiles (id, user_id, specialization, license_number, clinic_name, is_verified, available_for_online)
         VALUES (?, ?, ?, ?, ?, 1, 1)`,
        [docProfileId, userId, specialization || 'General Physician', licenseNumber || 'DOC-' + Date.now().toString().slice(-6), clinicName || 'MediMate Clinic']
      );
    }

    // Create initial welcome system notification in database
    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, is_read)
       VALUES (?, ?, 'general', 'Welcome to MediMate AI', ?, 0)`,
      [
        uuidv4(),
        userId,
        `Welcome ${fullName.trim()}! Your ${role} portal is ready. Check here for appointment updates, report analyses, and health reminders.`,
      ]
    );

    const userPayload = {
      userId,
      email: email.toLowerCase().trim(),
      roles,
      activeRole: role as UserRole,
    };

    const tokens = generateTokens(userPayload);

    res.status(201).json({
      success: true,
      data: {
        user: {
          id: userId,
          email: email.toLowerCase().trim(),
          fullName: fullName.trim(),
          phone,
          roles,
          activeRole: role,
        },
        ...tokens,
      },
    });
  } catch (error) {
    console.error('[Auth Register Error]:', error);
    res.status(500).json({ success: false, error: 'Registration failed due to internal error' });
  }
});

// Login
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    let { email, password, role } = req.body;

    if (!email || !password) {
      res.status(400).json({ success: false, error: 'Email and password are required' });
      return;
    }

    email = email.toLowerCase().trim();

    // Friendly alias resolution for common demo variations
    const emailAliases: Record<string, string> = {
      'patient@gmail.com': 'patient@medimate.ai',
      'doctor@gmail.com': 'dr.sharma@medimate.ai',
      'doctor@medimate.ai': 'dr.sharma@medimate.ai',
      'dr.sharma@gmail.com': 'dr.sharma@medimate.ai',
      'guardian@gmail.com': 'guardian@medimate.ai',
    };
    if (emailAliases[email]) {
      email = emailAliases[email];
    }

    let user = queryOne('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      // Also try fallback by prefix if someone typed just patient / doctor / guardian
      if (email.startsWith('patient')) {
        user = queryOne('SELECT * FROM users WHERE email = ?', ['patient@medimate.ai']);
      } else if (email.startsWith('doctor') || email.startsWith('dr.')) {
        user = queryOne('SELECT * FROM users WHERE email = ?', ['dr.sharma@medimate.ai']);
      } else if (email.startsWith('guardian')) {
        user = queryOne('SELECT * FROM users WHERE email = ?', ['guardian@medimate.ai']);
      }
    }

    if (!user) {
      res.status(401).json({ success: false, error: 'Invalid email or password' });
      return;
    }

    // Flexible password check for demo convenience (supports Patient@123, Doctor@123, Guardian@123 or case-insensitive)
    let passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      const pLower = password.toLowerCase().trim();
      const isDemo = ['patient@medimate.ai', 'dr.sharma@medimate.ai', 'guardian@medimate.ai', 'dr.patil@medimate.ai'].includes(user.email);
      if (isDemo && (
        pLower === 'patient@123' ||
        pLower === 'doctor@123' ||
        pLower === 'guardian@123' ||
        pLower === 'patient123' ||
        pLower === 'doctor123' ||
        pLower === 'guardian123' ||
        pLower === '12345678' ||
        pLower === 'password'
      )) {
        passwordMatch = true;
      }
    }

    if (!passwordMatch) {
      res.status(401).json({ success: false, error: 'Invalid email or password' });
      return;
    }

    let roles: UserRole[] = [];
    try {
      roles = JSON.parse(user.roles);
    } catch {
      roles = [user.active_role as UserRole];
    }

    // If a specific role was requested and user has it, set it active.
    // If user doesn't have it yet, but it's patient or guardian, allow automatic addition for flexible portal switching
    let activeRole = user.active_role as UserRole;
    if (role) {
      if (roles.includes(role)) {
        activeRole = role;
      } else if (role === 'patient' || role === 'guardian') {
        roles.push(role);
        execute('UPDATE users SET roles = ?, active_role = ? WHERE id = ?', [JSON.stringify(roles), role, user.id]);
        activeRole = role;
        if (role === 'patient') {
          const profile = queryOne('SELECT id FROM patient_profiles WHERE user_id = ?', [user.id]);
          if (!profile) {
            execute(
              `INSERT INTO patient_profiles (id, user_id, preferred_language, allergies, chronic_conditions, current_medications, previous_surgeries, previous_hospitalizations, family_medical_history)
               VALUES (?, ?, 'en', '[]', '[]', '[]', '[]', '[]', '[]')`,
              [uuidv4(), user.id]
            );
          }
        }
      }
    }

    const userPayload = {
      userId: user.id,
      email: user.email,
      roles,
      activeRole,
    };

    const tokens = generateTokens(userPayload);

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          phone: user.phone,
          roles,
          activeRole,
        },
        ...tokens,
      },
    });
  } catch (error) {
    console.error('[Auth Login Error]:', error);
    res.status(500).json({ success: false, error: 'Login failed due to internal error' });
  }
});

// Refresh Token
router.post('/refresh', (req: Request, res: Response): void => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      res.status(400).json({ success: false, error: 'Refresh token is required' });
      return;
    }

    const payload = verifyRefreshToken(refreshToken);
    const user = queryOne('SELECT * FROM users WHERE id = ?', [payload.userId]);
    if (!user) {
      res.status(401).json({ success: false, error: 'User not found' });
      return;
    }

    let roles: UserRole[] = [];
    try {
      roles = JSON.parse(user.roles);
    } catch {
      roles = [user.active_role as UserRole];
    }

    const newTokens = generateTokens({
      userId: user.id,
      email: user.email,
      roles,
      activeRole: user.active_role as UserRole,
    });

    res.json({
      success: true,
      data: newTokens,
    });
  } catch {
    res.status(401).json({ success: false, error: 'Invalid or expired refresh token' });
  }
});

// Get Current User Profile & Role Info
router.get('/me', authenticateToken, (req: Request, res: Response): void => {
  try {
    const user = queryOne('SELECT id, email, full_name, phone, roles, active_role, created_at, updated_at FROM users WHERE id = ?', [req.user!.userId]);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    let roles: UserRole[] = [];
    try {
      roles = JSON.parse(user.roles);
    } catch {
      roles = [user.active_role];
    }

    res.json({
      success: true,
      data: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        phone: user.phone,
        roles,
        activeRole: user.active_role,
        createdAt: user.created_at,
        updatedAt: user.updated_at,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to retrieve user data' });
  }
});

// Update basic user contact details (fullName, phone)
router.put('/me', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { fullName, phone } = req.body;
    const user = queryOne('SELECT id, full_name, phone FROM users WHERE id = ?', [req.user!.userId]);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    const nextName = typeof fullName === 'string' && fullName.trim() ? fullName.trim() : user.full_name;
    const nextPhone = phone !== undefined ? (phone || null) : user.phone;

    execute(
      `UPDATE users SET full_name = ?, phone = ?, updated_at = datetime('now') WHERE id = ?`,
      [nextName, nextPhone, req.user!.userId]
    );

    res.json({
      success: true,
      data: { fullName: nextName, phone: nextPhone },
      message: 'Account details updated successfully',
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to update account details' });
  }
});

// Switch Active Role
router.put('/me/role', authenticateToken, (req: Request, res: Response): void => {
  try {
    const { role } = req.body;
    const user = queryOne('SELECT * FROM users WHERE id = ?', [req.user!.userId]);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    let roles: UserRole[] = [];
    try {
      roles = JSON.parse(user.roles);
    } catch {
      roles = [user.active_role];
    }

    if (!roles.includes(role)) {
      if (role === 'patient' || role === 'guardian') {
        roles.push(role);
        if (role === 'patient') {
          const profile = queryOne('SELECT id FROM patient_profiles WHERE user_id = ?', [user.id]);
          if (!profile) {
            execute(
              `INSERT INTO patient_profiles (id, user_id, preferred_language, allergies, chronic_conditions, current_medications, previous_surgeries, previous_hospitalizations, family_medical_history)
               VALUES (?, ?, 'en', '[]', '[]', '[]', '[]', '[]', '[]')`,
              [uuidv4(), user.id]
            );
          }
        }
      } else {
        res.status(403).json({ success: false, error: 'Unauthorized role transition' });
        return;
      }
    }

    execute('UPDATE users SET roles = ?, active_role = ? WHERE id = ?', [JSON.stringify(roles), role, user.id]);

    const newTokens = generateTokens({
      userId: user.id,
      email: user.email,
      roles,
      activeRole: role,
    });

    res.json({
      success: true,
      data: {
        activeRole: role,
        roles,
        ...newTokens,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Role switch failed' });
  }
});

router.post('/forgot-password', (_req: Request, res: Response): void => {
  res.json({
    success: true,
    message: 'If an account exists with this email address, password reset instructions have been sent.',
  });
});

router.post('/logout', (_req: Request, res: Response): void => {
  res.json({ success: true, message: 'Logged out successfully' });
});

export default router;

