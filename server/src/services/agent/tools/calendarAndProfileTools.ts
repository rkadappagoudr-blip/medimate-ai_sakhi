// ============================================
// MediMate AI — Calendar/Schedule, User Profile, Visit Prep,
// Notifications & Authorized Email Draft Tools
// ============================================

import { query, queryOne, execute } from '../../../db/helpers.js';
import { recordAuditLog, saveUserMemoryWithConsent, getUserMemories } from '../auditAndMemoryService.js';
import { getIstTodayYyyyMmDd } from '../dateTimeParser.js';

export function getDailySchedule(userId: string, targetDate: string) {
  const appointments = query(
    `SELECT a.id, a.date, a.time_slot, a.status, a.consultation_type, a.clinic_name, a.booking_reference,
            u.full_name as doctor_name, dp.specialization
     FROM appointments a
     JOIN users u ON a.doctor_id = u.id
     LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
     WHERE a.patient_id = ? AND a.date = ? AND a.status != 'cancelled'
     ORDER BY a.time_slot ASC`,
    [userId, targetDate]
  );

  const allReminders = query(
    `SELECT id, title, description, remind_at, status, repeat_rule
     FROM reminders
     WHERE user_id = ? AND status = 'pending'
     ORDER BY remind_at ASC`,
    [userId]
  );
  const remindersForDate = allReminders.filter(r => String(r.remind_at || '').startsWith(targetDate));

  const medications = query(
    `SELECT id, name, dosage, frequency, scheduled_times, instructions
     FROM medications
     WHERE patient_id = ? AND is_active = 1`,
    [userId]
  ).map(m => {
    let times: string[] = [];
    try {
      times = JSON.parse(m.scheduled_times || '[]');
    } catch {}
    return {
      id: m.id,
      name: m.name,
      dosage: m.dosage,
      frequency: m.frequency,
      scheduledTimes: times,
      instructions: m.instructions || '',
    };
  });

  return {
    date: targetDate,
    appointments,
    reminders: remindersForDate,
    totalPendingReminders: allReminders.length,
    medications,
  };
}

export function getAuthorizedUserProfile(userId: string) {
  const user = queryOne('SELECT id, full_name, email, phone, active_role FROM users WHERE id = ?', [
    userId,
  ]);
  const profile = queryOne('SELECT * FROM patient_profiles WHERE user_id = ?', [userId]);
  if (!user) return null;

  let allergies: string[] = [];
  let conditions: string[] = [];
  let meds: string[] = [];
  try {
    allergies = JSON.parse(profile?.allergies || '[]');
  } catch {}
  try {
    conditions = JSON.parse(profile?.chronic_conditions || '[]');
  } catch {}
  try {
    meds = JSON.parse(profile?.current_medications || '[]');
  } catch {}

  return {
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    role: user.active_role,
    bloodGroup: profile?.blood_group || 'Not specified',
    allergies,
    chronicConditions: conditions,
    currentMedications: meds,
    memories: getUserMemories(userId),
  };
}

export function buildDoctorVisitPreparation(params: {
  userId: string;
  targetDate?: string;
  saveToMemory?: boolean;
}): {
  ok: boolean;
  appointment?: any;
  notes: string;
  questions: string[];
  savedNote?: boolean;
} {
  const today = getIstTodayYyyyMmDd();
  const dateFilter = params.targetDate;
  const appts = dateFilter
    ? query(
        `SELECT a.*, u.full_name as doctor_name, dp.specialization, dp.clinic_name
         FROM appointments a
         JOIN users u ON a.doctor_id = u.id
         LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
         WHERE a.patient_id = ? AND a.date = ? AND a.status != 'cancelled'
         ORDER BY a.time_slot ASC LIMIT 1`,
        [params.userId, dateFilter]
      )
    : query(
        `SELECT a.*, u.full_name as doctor_name, dp.specialization, dp.clinic_name
         FROM appointments a
         JOIN users u ON a.doctor_id = u.id
         LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
         WHERE a.patient_id = ? AND a.date >= ? AND a.status != 'cancelled'
         ORDER BY a.date ASC, a.time_slot ASC LIMIT 1`,
        [params.userId, today]
      );

  const appt = appts[0] || null;
  const profile = getAuthorizedUserProfile(params.userId);
  const activeMeds = query('SELECT name, dosage FROM medications WHERE patient_id = ? AND is_active = 1', [
    params.userId,
  ]);
  const recentReports = query(
    'SELECT report_name, report_date FROM medical_reports WHERE patient_id = ? ORDER BY created_at DESC LIMIT 2',
    [params.userId]
  );

  const questions: string[] = [
    'What is the most likely cause of my current symptoms, and do I need any confirmatory tests?',
    'Are my current medications compatible with any new treatment you recommend?',
    'What warning signs should prompt me to seek urgent follow-up?',
  ];
  if (recentReports.length > 0) {
    questions.push(`How do the results in my recent ${recentReports[0].report_name} affect my treatment plan?`);
  }

  const lines: string[] = [];
  if (appt) {
    lines.push(
      `Upcoming Visit: ${appt.doctor_name}${appt.specialization ? ` (${appt.specialization})` : ''} on ${appt.date} at ${appt.time_slot}${appt.clinic_name ? ` — ${appt.clinic_name}` : ''}.`
    );
  } else {
    lines.push('No upcoming appointment found in MediMate for that date, so here is a general doctor-visit checklist:');
  }

  if (profile) {
    if (profile.allergies.length > 0) lines.push(`Known Allergies: ${profile.allergies.join(', ')}`);
    if (profile.chronicConditions.length > 0)
      lines.push(`Existing Conditions: ${profile.chronicConditions.join(', ')}`);
  }
  if (activeMeds.length > 0) {
    lines.push(`Active Medications: ${activeMeds.map(m => `${m.name} (${m.dosage})`).join(', ')}`);
  }
  if (recentReports.length > 0) {
    lines.push(`Reports to Bring: ${recentReports.map(r => r.report_name).join(', ')}`);
  }

  const notes = lines.join('\n');
  let savedNote = false;
  if (params.saveToMemory) {
    const saveKey = appt ? `visit_prep_${appt.id}` : `visit_prep_${today}`;
    const res = saveUserMemoryWithConsent(
      params.userId,
      saveKey,
      `${notes}\nQuestions:\n- ${questions.join('\n- ')}`,
      true
    );
    savedNote = res.ok;
  }

  return { ok: true, appointment: appt, notes, questions, savedNote };
}

export function getAndManageNotifications(userId: string, markAllRead = false) {
  if (markAllRead) {
    execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [userId]);
    recordAuditLog(userId, 'sakhi_notifications_marked_read', 'notifications', userId);
  }
  const rows = query(
    `SELECT id, type, title, message, is_read, created_at
     FROM notifications
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 8`,
    [userId]
  );
  return {
    unreadCount: rows.filter(r => !r.is_read).length,
    notifications: rows.map(r => ({
      id: r.id,
      type: r.type,
      title: r.title,
      message: r.message,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    })),
  };
}
