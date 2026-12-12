import './config/env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import dns from 'dns';
import { fileURLToPath } from 'url';

// Force IPv4 first to prevent slow DNS/TLS stalls on dual-stack networks
dns.setDefaultResultOrder('ipv4first');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { initializeDatabase, closeDatabase } from './db/index.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import patientRoutes from './routes/patients.js';
import documentRoutes from './routes/documents.js';
import reportRoutes from './routes/reports.js';
import medicationRoutes from './routes/medications.js';
import appointmentRoutes from './routes/appointments.js';
import doctorRoutes from './routes/doctors.js';
import guardianRoutes from './routes/guardians.js';
import consultationRoutes from './routes/consultations.js';
import notificationRoutes from './routes/notifications.js';
import sakhiRoutes from './routes/sakhi.js';
import assistantRoutes from './routes/assistant.js';
import discoveryRoutes from './routes/discovery.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Middlewares
app.use(helmet({
  contentSecurityPolicy: false, // For easier dev setup
  crossOriginEmbedderPolicy: false,
}));
app.use(cors({
  origin: true, // Dynamically mirror requesting origin to safely allow credentials across any mobile/web client
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
}));
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API rate limiting (disabled inside Vitest runs)
if (!process.env.VITEST) {
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 400,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many requests. Please try again in a few minutes.' },
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many authentication attempts. Please try again later.' },
  });
  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
}

// API Routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/medications', medicationRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/guardians', guardianRoutes);
app.use('/api/consultations', consultationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/sakhi', sakhiRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/discovery', discoveryRoutes);

// Seed some initial verified doctors if none exist
async function seedInitialData() {
  const { queryOne, execute } = await import('./db/helpers.js');
  const existingDoc = queryOne("SELECT id FROM users WHERE email = 'dr.sharma@medimate.ai'");
  if (!existingDoc) {
    const bcrypt = (await import('bcryptjs')).default;
    const { v4: uuidv4 } = await import('uuid');
    const hash = await bcrypt.hash('Doctor@123', 10);
    
    const doc1Id = uuidv4();
    execute(
      `INSERT INTO users (id, email, password_hash, full_name, phone, roles, active_role)
       VALUES (?, 'dr.sharma@medimate.ai', ?, 'Dr. Ananya Sharma', '+91 98765 43210', '["doctor"]', 'doctor')`,
      [doc1Id, hash]
    );
    execute(
      `INSERT INTO doctor_profiles (id, user_id, specialization, license_number, clinic_name, clinic_address, bio, experience, consultation_fee, is_verified, available_for_online, latitude, longitude, city, pincode, operating_hours)
       VALUES (?, ?, 'Cardiologist', 'KA-MED-44219', 'HeartCare Specialty Clinic', 'Indiranagar, Bengaluru, Karnataka', 'Senior Consultant Cardiologist with 14+ years experience managing cardiovascular health and hypertension.', 14, 800, 1, 1, 12.9784, 77.6408, 'Bengaluru', '560038', 'Mo-Sa 09:00-18:00')`,
      [uuidv4(), doc1Id]
    );

    const doc2Id = uuidv4();
    execute(
      `INSERT INTO users (id, email, password_hash, full_name, phone, roles, active_role)
       VALUES (?, 'dr.patil@medimate.ai', ?, 'Dr. Ramesh Patil', '+91 98451 23456', '["doctor"]', 'doctor')`,
      [doc2Id, hash]
    );
    execute(
      `INSERT INTO doctor_profiles (id, user_id, specialization, license_number, clinic_name, clinic_address, bio, experience, consultation_fee, is_verified, available_for_online, latitude, longitude, city, pincode, operating_hours)
       VALUES (?, ?, 'General Physician', 'KA-MED-38102', 'Apollo Health City', 'Jayanagar, Bengaluru, Karnataka', 'Compassionate family physician specializing in preventive healthcare, diabetes, and geriatrics.', 10, 500, 1, 1, 12.9308, 77.5838, 'Bengaluru', '560011', 'Mo-Sa 09:00-17:30')`,
      [uuidv4(), doc2Id]
    );

    // Also seed a default sample patient user for testing: patient@medimate.ai / Patient@123
    const patId = uuidv4();
    const patHash = await bcrypt.hash('Patient@123', 10);
    execute(
      `INSERT INTO users (id, email, password_hash, full_name, phone, roles, active_role)
       VALUES (?, 'patient@medimate.ai', ?, 'Patient', '+91 99887 76655', '["patient","guardian"]', 'patient')`,
      [patId, patHash]
    );
    execute(
      `INSERT INTO patient_profiles (id, user_id, date_of_birth, gender, blood_group, preferred_language, allergies, chronic_conditions, current_medications)
       VALUES (?, ?, '1968-05-14', 'female', 'B+', 'en', '["Penicillin"]', '["Hypertension","Mild Type 2 Diabetes"]', '["Amlodipine 5mg","Metformin 500mg"]')`,
      [uuidv4(), patId]
    );
    execute(
      `INSERT INTO accessibility_preferences (user_id, interaction_mode, preferred_language, enable_read_aloud)
       VALUES (?, 'voice_text', 'en', 1)`,
      [patId]
    );

    // Seed dedicated Guardian account if not present
    const existingGuardian = queryOne("SELECT id FROM users WHERE email = 'guardian@medimate.ai'");
    if (!existingGuardian) {
      const guardId = uuidv4();
      const guardHash = await bcrypt.hash('Guardian@123', 10);
      execute(
        `INSERT INTO users (id, email, password_hash, full_name, phone, roles, active_role)
         VALUES (?, 'guardian@medimate.ai', ?, 'Rajesh Rao (Caretaker)', '+91 98451 88990', '["guardian"]', 'guardian')`,
        [guardId, guardHash]
      );
      // Link as guardian for Sunita Rao (patId)
      execute(
        `INSERT INTO guardian_relationships (id, guardian_user_id, patient_user_id, relationship_type, permissions, status)
         VALUES (?, ?, ?, 'son', '{"view_records":true,"manage_medications":true,"book_appointments":true}', 'accepted')`,
        [uuidv4(), guardId, patId]
      );
    }

    console.log('[Seed] Initial sample doctor, patient, and guardian accounts verified.');
  } else {
    // Check if guardian needs to be seeded even if doctor exists
    const bcrypt = (await import('bcryptjs')).default;
    const { v4: uuidv4 } = await import('uuid');
    const existingGuardian = queryOne("SELECT id FROM users WHERE email = 'guardian@medimate.ai'");
    if (!existingGuardian) {
      const patUser = queryOne("SELECT id FROM users WHERE email = 'patient@medimate.ai'");
      const guardId = uuidv4();
      const guardHash = await bcrypt.hash('Guardian@123', 10);
      execute(
        `INSERT INTO users (id, email, password_hash, full_name, phone, roles, active_role)
         VALUES (?, 'guardian@medimate.ai', ?, 'Rajesh Rao (Caretaker)', '+91 98451 88990', '["guardian"]', 'guardian')`,
        [guardId, guardHash]
      );
      if (patUser) {
        execute(
          `INSERT INTO guardian_relationships (id, guardian_user_id, patient_user_id, relationship_type, permissions, status)
           VALUES (?, ?, ?, 'son', '{"view_records":true,"manage_medications":true,"book_appointments":true}', 'accepted')`,
          [uuidv4(), guardId, patUser.id]
        );
      }
      console.log('[Seed] Guardian account created and linked to patient.');
    }
    // Ensure no legacy 'Sunita' records exist
    execute("UPDATE users SET full_name = 'Patient' WHERE full_name LIKE '%Sunita%' OR email = 'patient@medimate.ai'");
    // Backfill location metadata for existing seeded MediMate doctors if missing
    execute(
      `UPDATE doctor_profiles SET latitude = COALESCE(latitude, 12.9784), longitude = COALESCE(longitude, 77.6408), city = COALESCE(city, 'Bengaluru'), pincode = COALESCE(pincode, '560038'), operating_hours = COALESCE(operating_hours, 'Mo-Sa 09:00-18:00')
       WHERE license_number = 'KA-MED-44219'`
    );
    execute(
      `UPDATE doctor_profiles SET latitude = COALESCE(latitude, 12.9308), longitude = COALESCE(longitude, 77.5838), city = COALESCE(city, 'Bengaluru'), pincode = COALESCE(pincode, '560011'), operating_hours = COALESCE(operating_hours, 'Mo-Sa 09:00-17:30')
       WHERE license_number = 'KA-MED-38102'`
    );
  }

  // Ensure demo users have real initial database notifications if none exist yet
  const { v4: uuidv4Notif } = await import('uuid');
  const patUser = queryOne("SELECT id FROM users WHERE email = 'patient@medimate.ai'");
  if (patUser) {
    const existingNotif = queryOne('SELECT id FROM notifications WHERE user_id = ?', [patUser.id]);
    if (!existingNotif) {
      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, is_read)
         VALUES (?, ?, 'medication_reminder', 'Daily Medication Reminder', 'Remember to log your scheduled morning and evening doses in the Medicines tab.', 0)`,
        [uuidv4Notif(), patUser.id]
      );
      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, is_read)
         VALUES (?, ?, 'appointment_reminder', 'Routine Check-Up Reminder', 'You can consult verified specialists like Dr. Ananya Sharma anytime from Consult a Doctor.', 0)`,
        [uuidv4Notif(), patUser.id]
      );
      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, is_read)
         VALUES (?, ?, 'general', 'Welcome to MediMate AI', 'Your health vault and Sakhi AI assistant are active. Upload lab reports anytime for plain-English summaries.', 0)`,
        [uuidv4Notif(), patUser.id]
      );
    }

    const existingContact = queryOne('SELECT id FROM contacts WHERE user_id = ?', [patUser.id]);
    if (!existingContact) {
      const doc = queryOne("SELECT full_name, phone, email FROM users WHERE email = 'dr.sharma@medimate.ai'");
      if (doc?.phone) {
        execute(
          `INSERT INTO contacts (id, user_id, name, relation, phone, email, notes)
           VALUES (?, ?, ?, 'Doctor (Cardiologist)', ?, ?, 'Verified MediMate Specialist')`,
          [uuidv4Notif(), patUser.id, doc.full_name, doc.phone, doc.email]
        );
      }
      const guard = queryOne("SELECT full_name, phone, email FROM users WHERE email = 'guardian@medimate.ai'");
      if (guard?.phone) {
        execute(
          `INSERT INTO contacts (id, user_id, name, relation, phone, email, notes)
           VALUES (?, ?, ?, 'Caregiver / Guardian', ?, ?, 'Authorized Family Caregiver')`,
          [uuidv4Notif(), patUser.id, guard.full_name, guard.phone, guard.email]
        );
      }
    }
  }
}

// Serve static frontend bundle if available (Unified full-stack deployment)
const candidateClientDistPaths = [
  path.resolve(__dirname, '../../client/dist'),
  path.resolve(__dirname, '../../../../client/dist'),
  path.resolve(__dirname, '../../../client/dist'),
  path.resolve(process.cwd(), 'client/dist'),
  path.resolve(process.cwd(), '../client/dist'),
];
const clientDist = candidateClientDistPaths.find(p => fs.existsSync(p));
if (clientDist) {
  console.log(`[Frontend] Serving static frontend build from: ${clientDist}`);
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  console.warn('[Frontend] Static client dist not found. API routes are active.');
}

// Error handling middleware
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const msg =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the maximum allowed size limit.'
        : err.message || 'Invalid file upload request.';
    res.status(status).json({ success: false, error: msg });
    return;
  }
  if (typeof err?.message === 'string' && err.message.startsWith('File type not allowed:')) {
    res.status(400).json({ success: false, error: err.message });
    return;
  }
  console.error('[Unhandled Error]:', err);
  res.status(500).json({ success: false, error: err.message || 'Internal server error' });
});

// Helper to get local network IP addresses
function getNetworkAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return addresses;
}

let activeServer: ReturnType<typeof app.listen> | null = null;

// Start Server
export async function start() {
  try {
    await initializeDatabase();
    await seedInitialData();
    const portNum = Number(PORT);
    const server = app.listen(portNum, '0.0.0.0', () => {
      console.log(`\n======================================================`);
      console.log(`🏥 MediMate AI Full-Stack Server is Running!`);
      console.log(`➜ Local:   http://localhost:${portNum}`);
      const ips = getNetworkAddresses();
      ips.forEach(ip => {
        console.log(`➜ Network: http://${ip}:${portNum}`);
      });
      console.log(`======================================================\n`);
    });

    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        console.error(
          `[Server Startup Failure]: Port ${portNum} is already in use. Stop the existing server process on port ${portNum} or set a different PORT in server/.env.`
        );
      } else {
        console.error('[Server Error]:', err);
      }
      closeDatabase();
      process.exit(1);
    });

    activeServer = server;
    return server;
  } catch (error) {
    console.error('[Server Startup Failure]:', error);
    return null;
  }
}

export { app, seedInitialData };

if (!process.env.VITEST) {
  start();
  let shuttingDown = false;
  const handleShutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const finish = () => {
      closeDatabase();
      process.exit(0);
    };
    if (activeServer) {
      activeServer.close(() => finish());
      setTimeout(finish, 1500).unref();
    } else {
      finish();
    }
  };
  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}

