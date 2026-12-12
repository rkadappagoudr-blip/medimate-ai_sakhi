import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import http from 'http';

process.env.DATABASE_PATH = ':memory:';

import { app, seedInitialData } from './index.js';
import { initializeDatabase, closeDatabase } from './db/index.js';
import { getGeminiModel } from './services/ai.js';

interface TestResponse {
  status: number;
  body: any;
  text: string;
}

function invokeApp(
  method: string,
  url: string,
  options: { body?: any; headers?: Record<string, string> } = {}
): Promise<TestResponse> {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough() as any;
    socket.remoteAddress = '127.0.0.1';
    socket.destroy = () => {};

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;

    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(options.headers || {})) {
      headers[k.toLowerCase()] = v;
    }

    let rawBody: Buffer | null = null;
    if (options.body !== undefined) {
      if (Buffer.isBuffer(options.body)) {
        rawBody = options.body;
      } else {
        const jsonStr = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
        rawBody = Buffer.from(jsonStr, 'utf8');
        headers['content-type'] = headers['content-type'] || 'application/json';
      }
      headers['content-length'] = String(rawBody.byteLength);
    }
    req.headers = headers;

    const res = new http.ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    (res as any).write = (chunk: any, ...args: any[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return origWrite(chunk, ...args);
    };

    (res as any).end = (chunk?: any, ...args: any[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const result = origEnd(chunk, ...args);
      const text = Buffer.concat(chunks).toString('utf8');
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      resolve({ status: res.statusCode, body: parsed, text });
      return result;
    };

    (app as unknown as EventEmitter);
    app(req as any, res as any, (err: any) => {
      if (err) reject(err);
    });

    process.nextTick(() => {
      if (rawBody) {
        req.push(rawBody);
      }
      req.push(null);
    });
  });
}

describe('MediMate AI End-to-End API Integration Tests', () => {
  let patientToken = '';
  let doctorToken = '';
  let guardianToken = '';
  let patientId = '';
  let doctorId = '';

  beforeAll(async () => {
    await initializeDatabase();
    await seedInitialData();
  });

  afterAll(() => {
    closeDatabase();
  });

  it('returns healthy status and loads env configuration for Sakhi', async () => {
    const healthRes = await invokeApp('GET', '/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('healthy');

    const sakhiRes = await invokeApp('GET', '/api/sakhi/status');
    expect(sakhiRes.status).toBe(200);
    expect(sakhiRes.body.success).toBe(true);
    expect(sakhiRes.body.data.agentName).toBe('MediMate Sakhi AI');
    expect(typeof sakhiRes.body.data.model).toBe('string');
    expect(sakhiRes.body.data.model.length).toBeGreaterThan(0);

    // Verify getGeminiModel honors explicit preference dynamically without hardcoding a legacy ID
    const prevModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_MODEL = 'gemini-3.5-flash';
    expect(getGeminiModel()).toBe('gemini-3.5-flash');
    process.env.GEMINI_MODEL = prevModel;
  });

  it('authenticates seeded patient, doctor, and guardian accounts', async () => {
    const patLogin = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'patient@medimate.ai', password: 'Patient@123', role: 'patient' },
    });
    expect(patLogin.status).toBe(200);
    expect(patLogin.body.success).toBe(true);
    patientToken = patLogin.body.data.accessToken;
    patientId = patLogin.body.data.user.id;

    const docLogin = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'dr.sharma@medimate.ai', password: 'Doctor@123', role: 'doctor' },
    });
    expect(docLogin.status).toBe(200);
    doctorToken = docLogin.body.data.accessToken;
    doctorId = docLogin.body.data.user.id;

    const guardLogin = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'guardian@medimate.ai', password: 'Guardian@123', role: 'guardian' },
    });
    expect(guardLogin.status).toBe(200);
    guardianToken = guardLogin.body.data.accessToken;
  });

  it('supports medication CRUD, partial PUT updates, and dose recording without undefined binding errors', async () => {
    const addRes = await invokeApp('POST', '/api/medications', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        name: 'Metformin',
        dosage: '500mg',
        frequency: 'twice_daily',
        scheduledTimes: ['08:00', '20:00'],
        instructions: 'After meals',
      },
    });
    expect(addRes.status).toBe(201);
    const medId = addRes.body.data.id;

    // Partial update (omitting optional fields previously crashed sql.js with undefined binding)
    const updRes = await invokeApp('PUT', `/api/medications/${medId}`, {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { dosage: '850mg' },
    });
    expect(updRes.status).toBe(200);

    const eventRes = await invokeApp('POST', `/api/medications/${medId}/events`, {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { status: 'taken', scheduledTime: '08:00' },
    });
    expect(eventRes.status).toBe(200);

    const todayRes = await invokeApp('GET', '/api/medications/today', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(todayRes.status).toBe(200);
    const takenDose = todayRes.body.data.find((d: any) => d.medicationId === medId && d.scheduledTime === '08:00');
    expect(takenDose?.status).toBe('taken');
  });

  it('supports guardian booking on behalf of patient, doctor response, and consultation creation', async () => {
    const date = new Date(Date.now() + 86400000).toISOString().split('T')[0];

    const bookRes = await invokeApp('POST', '/api/appointments', {
      headers: { Authorization: `Bearer ${guardianToken}` },
      body: {
        doctorId,
        patientId,
        date,
        timeSlot: '10:30',
        consultationType: 'online',
        symptoms: 'Routine blood pressure follow-up',
      },
    });
    expect(bookRes.status).toBe(201);
    const apptId = bookRes.body.data.id;

    // Guardian sees the appointment booked for the patient
    const guardAppts = await invokeApp('GET', '/api/appointments', {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    expect(guardAppts.status).toBe(200);
    expect(guardAppts.body.data.some((a: any) => a.id === apptId)).toBe(true);

    // Doctor accepts the appointment
    const acceptRes = await invokeApp('PUT', `/api/appointments/${apptId}/respond`, {
      headers: { Authorization: `Bearer ${doctorToken}` },
      body: { action: 'accept' },
    });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('confirmed');

    // Doctor completes consultation and issues prescription
    const consRes = await invokeApp('POST', '/api/consultations', {
      headers: { Authorization: `Bearer ${doctorToken}` },
      body: {
        appointmentId: apptId,
        patientId,
        diagnosis: 'Controlled Hypertension',
        notes: 'BP 122/80 mmHg',
        medications: [{ name: 'Amlodipine', dosage: '5mg', frequency: 'Once daily', duration: '30 days', instructions: 'Morning' }],
      },
    });
    expect(consRes.status).toBe(201);
  });

  it('updates doctor profile including licenseNumber and guardian account phone', async () => {
    const docUpd = await invokeApp('PUT', '/api/doctors/profile', {
      headers: { Authorization: `Bearer ${doctorToken}` },
      body: { licenseNumber: 'KA-MED-99999', consultationFee: 900 },
    });
    expect(docUpd.status).toBe(200);

    const docProfile = await invokeApp('GET', '/api/doctors/profile/me', {
      headers: { Authorization: `Bearer ${doctorToken}` },
    });
    expect(docProfile.status).toBe(200);
    expect(docProfile.body.data.licenseNumber).toBe('KA-MED-99999');
    expect(docProfile.body.data.consultationFee).toBe(900);

    const guardUpd = await invokeApp('PUT', '/api/auth/me', {
      headers: { Authorization: `Bearer ${guardianToken}` },
      body: { phone: '+91 90000 11111' },
    });
    expect(guardUpd.status).toBe(200);
    expect(guardUpd.body.data.phone).toBe('+91 90000 11111');
  });

  it('filters pending guardian requests out of /my-patients and allows claiming invited guardian on register', async () => {
    const inviteRes = await invokeApp('POST', '/api/guardians/invite', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { guardianEmail: 'invited.care@medimate.ai', relationshipType: 'sister' },
    });
    expect(inviteRes.status).toBe(201);

    const regInvited = await invokeApp('POST', '/api/auth/register', {
      body: {
        email: 'invited.care@medimate.ai',
        password: 'Password@123',
        fullName: 'Kavya Caregiver',
        role: 'guardian',
      },
    });
    expect(regInvited.status).toBe(201);
    const invitedToken = regInvited.body.data.accessToken;

    const myPats = await invokeApp('GET', '/api/guardians/my-patients', {
      headers: { Authorization: `Bearer ${invitedToken}` },
    });
    expect(myPats.status).toBe(200);
    expect(myPats.body.data.length).toBe(1);
    expect(myPats.body.data[0].status).toBe('accepted');
  });

  it('enforces Sakhi medical domain guard and emergency 112 notice', async () => {
    const nonMed = await invokeApp('POST', '/api/sakhi/chat', {
      body: { message: 'Write a python script for quick sort', language: 'en' },
    });
    expect(nonMed.status).toBe(200);
    expect(nonMed.body.data.domainCategory).toBe('NON_MEDICAL');

    const emergency = await invokeApp('POST', '/api/sakhi/chat', {
      body: { message: 'I am having severe chest pain and difficulty breathing', language: 'en' },
    });
    expect(emergency.status).toBe(200);
    expect(emergency.body.data.reply).toContain('112');
  });

  it('supports Sakhi Kannada conversation shift, previous conversation sessions, and file upload analysis', async () => {
    // 1. Shift to Kannada command
    const knShift = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'Please shift to Kannada conversation', language: 'en' },
    });
    expect(knShift.status).toBe(200);
    expect(knShift.body.data.actions.some((a: any) => a.type === 'switch_language' && a.payload.language === 'kn')).toBe(true);
    expect(knShift.body.data.reply).toMatch(/[\u0C80-\u0CFF]/);
    const firstSessionId = knShift.body.data.sessionId;
    expect(firstSessionId).toBeTruthy();

    // 2. Start a second conversation session specifically in Kannada
    const resetRes = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'kn' },
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.language).toBe('kn');
    const secondSessionId = resetRes.body.data.id;
    expect(secondSessionId).not.toBe(firstSessionId);

    // 3. Upload a medical document directly in the second Sakhi session
    const boundary = '----MediMateTestBoundary12345';
    const fileContent = 'Patient CBC Report\nHemoglobin: 13.8 g/dL (Ref: 12.0 - 16.0)\nFasting Glucose: 94 mg/dL';
    const multipartBody = Buffer.from(
      [
        `--${boundary}`,
        'Content-Disposition: form-data; name="language"',
        '',
        'kn',
        `--${boundary}`,
        'Content-Disposition: form-data; name="sessionId"',
        '',
        secondSessionId,
        `--${boundary}`,
        'Content-Disposition: form-data; name="file"; filename="lab-summary.txt"',
        'Content-Type: text/plain',
        '',
        fileContent,
        `--${boundary}--`,
        '',
      ].join('\r\n'),
      'utf8'
    );

    const uploadRes = await invokeApp('POST', '/api/sakhi/upload', {
      headers: {
        Authorization: `Bearer ${patientToken}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      body: multipartBody,
    });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.success).toBe(true);
    expect(uploadRes.body.data.attachment.fileName).toBe('lab-summary.txt');
    expect(uploadRes.body.data.reportContext.extractedText).toContain('Hemoglobin: 13.8 g/dL');
    expect(uploadRes.body.data.reply).toMatch(/[\u0C80-\u0CFF]/);

    // 4. Verify English & Kannada previous sessions are cleanly partitioned & reloading preserves attachment
    const sessionsRes = await invokeApp('GET', '/api/sakhi/sessions', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(sessionsRes.status).toBe(200);
    expect(sessionsRes.body.data.some((s: any) => s.id === firstSessionId)).toBe(true);
    expect(sessionsRes.body.data.some((s: any) => s.id === secondSessionId)).toBe(true);

    const enSessionsRes = await invokeApp('GET', '/api/sakhi/sessions?language=en', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(enSessionsRes.status).toBe(200);
    expect(enSessionsRes.body.data.some((s: any) => s.id === firstSessionId)).toBe(true);
    expect(enSessionsRes.body.data.some((s: any) => s.id === secondSessionId)).toBe(false);

    const knSessionsRes = await invokeApp('GET', '/api/sakhi/sessions?language=kn', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(knSessionsRes.status).toBe(200);
    expect(knSessionsRes.body.data.some((s: any) => s.id === secondSessionId)).toBe(true);
    expect(knSessionsRes.body.data.some((s: any) => s.id === firstSessionId)).toBe(false);

    const reloadSecond = await invokeApp('GET', `/api/sakhi/session?sessionId=${secondSessionId}&language=kn`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(reloadSecond.status).toBe(200);
    expect(reloadSecond.body.data.messages.some((m: any) => m.attachment?.fileName === 'lab-summary.txt')).toBe(true);

    // 5. Delete first session cleanly
    const delRes = await invokeApp('DELETE', `/api/sakhi/sessions/${firstSessionId}`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(delRes.status).toBe(200);

    // 6. Verify document view endpoint enforces authentication (401 without token, 403 for unrelated user, 200 for owner & treating doctor)
    const uploadedDocId = uploadRes.body.data.attachment.documentId;
    const unauthView = await invokeApp('GET', `/api/documents/${uploadedDocId}/view`);
    expect(unauthView.status).toBe(401);

    const strangerReg = await invokeApp('POST', '/api/auth/register', {
      body: {
        email: 'stranger.audit@medimate.ai',
        password: 'Password@123',
        fullName: 'Unrelated User',
        role: 'patient',
      },
    });
    expect(strangerReg.status).toBe(201);
    const strangerToken = strangerReg.body.data.accessToken;

    const otherUserView = await invokeApp('GET', `/api/documents/${uploadedDocId}/view`, {
      headers: { Authorization: `Bearer ${strangerToken}` },
    });
    expect(otherUserView.status).toBe(403);

    const treatingDoctorView = await invokeApp('GET', `/api/documents/${uploadedDocId}/view`, {
      headers: { Authorization: `Bearer ${doctorToken}` },
    });
    expect(treatingDoctorView.status).toBe(200);

    const ownerQueryView = await invokeApp('GET', `/api/documents/${uploadedDocId}/view?token=${encodeURIComponent(patientToken)}`);
    expect(ownerQueryView.status).toBe(200);
    expect(ownerQueryView.text).toContain('Hemoglobin: 13.8 g/dL');
  });
});
