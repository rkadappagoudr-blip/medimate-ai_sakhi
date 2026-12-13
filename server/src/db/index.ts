// ============================================
// MediMate AI - Database Connection & Setup (sql.js)
// ============================================

import '../config/env.js';
import initSqlJs, { type Database } from 'sql.js';
import fs from 'fs';
import path from 'path';
import { getDatabasePath } from '../config/env.js';

let db: Database | null = null;
let saveInterval: ReturnType<typeof setInterval> | null = null;

function resolveDbPath(): string {
  return getDatabasePath();
}

/**
 * Returns the database instance. Throws if not initialized.
 */
export function getDb(): Database {
  if (!db) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return db;
}

/**
 * Save the in-memory database to disk.
 */
export function saveDatabase(): void {
  if (!db) return;
  const dbPath = resolveDbPath();
  if (dbPath === ':memory:') return;
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

/**
 * Create all tables if they don't exist.
 */
function createTables(database: Database): void {
  database.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT,
      roles TEXT NOT NULL DEFAULT '[]',
      active_role TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS patient_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      date_of_birth TEXT,
      gender TEXT,
      blood_group TEXT,
      preferred_language TEXT DEFAULT 'en',
      country TEXT,
      state TEXT,
      city TEXT,
      address TEXT,
      allergies TEXT DEFAULT '[]',
      chronic_conditions TEXT DEFAULT '[]',
      current_medications TEXT DEFAULT '[]',
      previous_surgeries TEXT DEFAULT '[]',
      previous_hospitalizations TEXT DEFAULT '[]',
      family_medical_history TEXT DEFAULT '[]',
      special_needs TEXT,
      emergency_contact_name TEXT,
      emergency_contact_phone TEXT,
      emergency_contact_relation TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS doctor_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      specialization TEXT NOT NULL,
      license_number TEXT NOT NULL,
      clinic_name TEXT,
      clinic_address TEXT,
      bio TEXT,
      experience INTEGER,
      consultation_fee REAL,
      is_verified INTEGER DEFAULT 0,
      available_for_online INTEGER DEFAULT 1,
      latitude REAL,
      longitude REAL,
      city TEXT,
      pincode TEXT,
      operating_hours TEXT,
      booking_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS guardian_relationships (
      id TEXT PRIMARY KEY,
      patient_user_id TEXT NOT NULL,
      guardian_user_id TEXT NOT NULL,
      relationship_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      permissions TEXT DEFAULT '{"viewProfile":true,"viewReports":true,"viewMedications":true,"viewAppointments":true,"bookAppointments":false,"viewDocuments":false}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (guardian_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      original_name TEXT NOT NULL,
      category TEXT DEFAULT 'other',
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      processing_status TEXT DEFAULT 'pending',
      extracted_text TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS medical_reports (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      document_id TEXT,
      report_name TEXT NOT NULL,
      category TEXT DEFAULT 'other',
      report_date TEXT,
      upload_date TEXT NOT NULL DEFAULT (datetime('now')),
      extracted_text TEXT,
      ai_summary TEXT,
      findings TEXT,
      processing_status TEXT DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS medications (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      frequency TEXT NOT NULL,
      scheduled_times TEXT DEFAULT '[]',
      start_date TEXT NOT NULL,
      end_date TEXT,
      prescribed_by TEXT,
      instructions TEXT,
      reminder_enabled INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS medication_events (
      id TEXT PRIMARY KEY,
      medication_id TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      taken_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (medication_id) REFERENCES medications(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      booked_by TEXT NOT NULL,
      date TEXT NOT NULL,
      time_slot TEXT NOT NULL,
      consultation_type TEXT DEFAULT 'in_person',
      status TEXT DEFAULT 'pending',
      symptoms TEXT,
      notes TEXT,
      follow_up_instructions TEXT,
      cancelled_at TEXT,
      cancel_reason TEXT,
      booking_reference TEXT,
      clinic_name TEXT,
      clinic_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (booked_by) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS doctor_availability (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      slot_duration INTEGER DEFAULT 30,
      is_active INTEGER DEFAULT 1,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS consultations (
      id TEXT PRIMARY KEY,
      appointment_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      notes TEXT,
      diagnosis TEXT,
      assessment TEXT,
      follow_up_date TEXT,
      follow_up_instructions TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS prescriptions (
      id TEXT PRIMARY KEY,
      consultation_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      medications TEXT DEFAULT '[]',
      notes TEXT,
      issued_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (consultation_id) REFERENCES consultations(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'general',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      related_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS accessibility_preferences (
      user_id TEXT PRIMARY KEY,
      interaction_mode TEXT DEFAULT 'text',
      preferred_language TEXT DEFAULT 'en',
      enable_navigation_announcements INTEGER DEFAULT 0,
      enable_read_aloud INTEGER DEFAULT 0,
      font_size TEXT DEFAULT 'normal',
      high_contrast INTEGER DEFAULT 0,
      reduced_motion INTEGER DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      resource_type TEXT,
      resource_id TEXT,
      details TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      relation TEXT,
      phone TEXT NOT NULL,
      email TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      remind_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      repeat_rule TEXT NOT NULL DEFAULT 'none',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS sakhi_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT DEFAULT 'Sakhi Assistant Session',
      summary TEXT,
      task_state_json TEXT DEFAULT '{}',
      session_memory_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS sakhi_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      sender TEXT NOT NULL CHECK(sender IN ('user', 'sakhi')),
      text TEXT NOT NULL,
      task_plan_json TEXT,
      tools_used_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (session_id) REFERENCES sakhi_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS sakhi_user_memory (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      memory_key TEXT NOT NULL,
      memory_value TEXT NOT NULL,
      consent_granted INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, memory_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS patient_vitals (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      bp TEXT,
      pulse TEXT,
      sugar TEXT,
      spo2 TEXT,
      temp TEXT,
      recorded_by TEXT,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS guardian_care_notes (
      id TEXT PRIMARY KEY,
      patient_user_id TEXT NOT NULL,
      guardian_user_id TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (guardian_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Create indexes for frequently queried columns
  database.run(`CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_patient_profiles_user_id ON patient_profiles(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_doctor_profiles_user_id ON doctor_profiles(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_documents_patient_id ON documents(patient_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_medical_reports_patient_id ON medical_reports(patient_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_medications_patient_id ON medications(patient_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_medication_events_medication_id ON medication_events(medication_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_appointments_patient_id ON appointments(patient_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_appointments_doctor_id ON appointments(doctor_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_doctor_availability_doctor_id ON doctor_availability(doctor_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_consultations_appointment_id ON consultations(appointment_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_guardian_relationships_patient ON guardian_relationships(patient_user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_guardian_relationships_guardian ON guardian_relationships(guardian_user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_reminders_user_id ON reminders(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_sakhi_sessions_user_id ON sakhi_sessions(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_sakhi_messages_session_id ON sakhi_messages(session_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_sakhi_user_memory_user_id ON sakhi_user_memory(user_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_patient_vitals_patient_id ON patient_vitals(patient_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_guardian_care_notes_patient ON guardian_care_notes(patient_user_id, guardian_user_id)`);

  // Safe schema migrations for existing SQLite databases
  const ensureColumn = (table: string, column: string, definition: string) => {
    const stmt = database.prepare(`PRAGMA table_info(${table})`);
    const cols: string[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject() as any;
      if (row.name) cols.push(String(row.name));
    }
    stmt.free();
    if (!cols.includes(column)) {
      database.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };

  ensureColumn('doctor_profiles', 'latitude', 'REAL');
  ensureColumn('doctor_profiles', 'longitude', 'REAL');
  ensureColumn('doctor_profiles', 'city', 'TEXT');
  ensureColumn('doctor_profiles', 'pincode', 'TEXT');
  ensureColumn('doctor_profiles', 'operating_hours', 'TEXT');
  ensureColumn('doctor_profiles', 'booking_url', 'TEXT');
  ensureColumn('appointments', 'booking_reference', 'TEXT');
  ensureColumn('appointments', 'clinic_name', 'TEXT');
  ensureColumn('appointments', 'clinic_address', 'TEXT');
  ensureColumn('medical_reports', 'ai_summary_kn', 'TEXT');
  ensureColumn('sakhi_messages', 'attachment_json', 'TEXT');
  ensureColumn('sakhi_sessions', 'language', "TEXT NOT NULL DEFAULT 'en'");
}

/**
 * Initialize the database: load from disk or create new, create tables, start auto-save.
 */
export async function initializeDatabase(): Promise<Database> {
  const SQL = await initSqlJs();
  const dbPath = resolveDbPath();

  let filebuffer: Buffer | null = null;
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(dbPath)) {
      filebuffer = fs.readFileSync(dbPath);
    }
  }

  db = filebuffer ? new SQL.Database(filebuffer) : new SQL.Database();

  // Enable WAL mode and foreign keys
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA foreign_keys = ON');

  createTables(db);

  // Save to disk immediately after table creation
  saveDatabase();

  // Auto-save every 30 seconds
  if (saveInterval) {
    clearInterval(saveInterval);
  }
  saveInterval = setInterval(() => {
    saveDatabase();
  }, 30_000);

  console.log('[DB] Database initialized successfully');
  return db;
}

/**
 * Close the database and stop auto-save.
 */
export function closeDatabase(): void {
  if (saveInterval) {
    clearInterval(saveInterval);
    saveInterval = null;
  }
  if (db) {
    saveDatabase();
    db.close();
    db = null;
  }
  console.log('[DB] Database closed');
}
