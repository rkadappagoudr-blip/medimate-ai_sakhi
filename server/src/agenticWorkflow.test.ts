import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import http from 'http';

process.env.DATABASE_PATH = ':memory:';

import { app, seedInitialData } from './index.js';
import { initializeDatabase, closeDatabase } from './db/index.js';
import { queryOne } from './db/helpers.js';
import { executeRegisteredTool } from './services/tools.js';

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
      const jsonStr = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      rawBody = Buffer.from(jsonStr, 'utf8');
      headers['content-type'] = headers['content-type'] || 'application/json';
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

describe('Sakhi Autonomous Personal Agentic AI End-to-End Tests (Section 11)', () => {
  let patientToken = '';
  let sessionId = '';

  beforeAll(async () => {
    await initializeDatabase();
    await seedInitialData();

    const loginRes = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'patient@medimate.ai', password: 'Patient@123', role: 'patient' },
    });
    expect(loginRes.status).toBe(200);
    patientToken = loginRes.body.data.accessToken;
  });

  afterAll(() => {
    closeDatabase();
  });

  it('Multi-turn Siri-style Appointment Booking -> Rescheduling -> Cancellation with Persistence & Audit Verification', async () => {
    const auth = { Authorization: `Bearer ${patientToken}` };

    // Turn 1: "I want to book an appointment."
    const t1 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'I want to book an appointment.' },
    });
    expect(t1.status).toBe(200);
    sessionId = t1.body.data.sessionId;
    expect(sessionId).toBeTruthy();

    // Turn 2: "I need a cardiologist."
    const t2 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'I need a cardiologist.', context: { sessionId } },
    });
    expect(t2.status).toBe(200);
    expect(t2.body.data.taskState.workflow).toBe('direct_booking');
    expect(t2.body.data.taskState.specialty).toBe('Cardiologist');
    expect(t2.body.data.reply.toLowerCase()).toContain('date');

    // Turn 3: "Tomorrow."
    const t3 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Tomorrow.', context: { sessionId } },
    });
    expect(t3.status).toBe(200);
    expect(t3.body.data.taskState.preferredDate).toBeTruthy();
    expect(t3.body.data.reply.toLowerCase()).toContain('time');

    // Turn 4: "Around 10 AM." -> searches real slots
    const t4 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Around 10 AM.', context: { sessionId } },
    });
    expect(t4.status).toBe(200);
    expect(t4.body.data.toolsUsed).toContain('search_available_appointments');
    expect(t4.body.data.taskState.candidateOptions.length).toBeGreaterThanOrEqual(1);
    expect(t4.body.data.taskState.candidateOptions[0].timeSlot).toBe('10:00');

    // Turn 5: "What about 11 AM?" -> updates preferred time & checks real 11:00 slot
    const t5 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'What about 11 AM?', context: { sessionId } },
    });
    expect(t5.status).toBe(200);
    expect(t5.body.data.toolsUsed).toContain('search_available_appointments');
    expect(t5.body.data.taskState.candidateOptions[0].timeSlot).toBe('11:00');

    // Turn 6: "Okay, book that one." -> requests confirmation (does NOT book prematurely)
    const t6 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Okay, book that one.', context: { sessionId } },
    });
    expect(t6.status).toBe(200);
    expect(t6.body.data.taskState.pendingConfirmation?.kind).toBe('book_appointment');
    expect(t6.body.data.reply.toLowerCase()).toContain('confirm');

    // Turn 7: "Yes." -> executes real booking, verifies DB row, records audit log
    const t7 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Yes.', context: { sessionId } },
    });
    expect(t7.status).toBe(200);
    expect(t7.body.data.toolsUsed).toContain('book_appointment');
    expect(t7.body.data.reply).toContain('MED-');
    const bookedId = t7.body.data.taskState.lastBookedAppointmentId;
    expect(bookedId).toBeTruthy();

    const dbRow = queryOne('SELECT * FROM appointments WHERE id = ?', [bookedId]);
    expect(dbRow).toBeDefined();
    expect(dbRow.time_slot).toBe('11:00');

    // Reschedule: "Reschedule my appointment to tomorrow at 2:30 PM" -> "Yes"
    const r1 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Reschedule my appointment to tomorrow at 2:30 PM', context: { sessionId } },
    });
    expect(r1.status).toBe(200);
    expect(r1.body.data.taskState.pendingConfirmation?.kind).toBe('reschedule_appointment');

    const r2 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Yes', context: { sessionId } },
    });
    expect(r2.status).toBe(200);
    expect(r2.body.data.toolsUsed).toContain('reschedule_appointment');
    const updatedRow = queryOne('SELECT time_slot FROM appointments WHERE id = ?', [bookedId]);
    expect(updatedRow.time_slot).toBe('14:30');

    // Cancel: "Cancel my previous booking" -> "Yes"
    const c1 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Cancel my previous booking', context: { sessionId } },
    });
    expect(c1.status).toBe(200);
    expect(c1.body.data.taskState.pendingConfirmation?.kind).toBe('cancel_appointment');

    const c2 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Yes', context: { sessionId } },
    });
    expect(c2.status).toBe(200);
    expect(c2.body.data.toolsUsed).toContain('cancel_appointment');
    const cancelledRow = queryOne('SELECT status FROM appointments WHERE id = ?', [bookedId]);
    expect(cancelledRow.status).toBe('cancelled');

    // Check audit logs recorded booking, reschedule, and cancellation
    const auditRes = await invokeApp('GET', '/api/sakhi/audit-logs', { headers: auth });
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.data.map((a: any) => a.action);
    expect(actions).toContain('sakhi_appointment_booked');
    expect(actions).toContain('sakhi_appointment_rescheduled');
    expect(actions).toContain('sakhi_appointment_cancelled');
  });

  it('Natural Reminders, Daily Schedule/Calendar, Visit Prep, Navigation, Memory Persistence & Auth Enforcement', async () => {
    const auth = { Authorization: `Bearer ${patientToken}` };

    // Natural reminder: "Remind me about my meeting tomorrow"
    const rem1 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Remind me about my meeting tomorrow', context: { sessionId } },
    });
    expect(rem1.status).toBe(200);
    expect(rem1.body.data.toolsUsed).toContain('create_reminder');
    expect(rem1.body.data.reply.toLowerCase()).toContain('meeting');

    // Natural reminder: "Create a reminder for next Monday"
    const rem2 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Create a reminder for next Monday', context: { sessionId } },
    });
    expect(rem2.status).toBe(200);
    expect(rem2.body.data.toolsUsed).toContain('create_reminder');

    // Schedule & Calendar check: "What appointments do I have tomorrow?" & "Check my schedule"
    const sched = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'What appointments do I have tomorrow?', context: { sessionId } },
    });
    expect(sched.status).toBe(200);
    expect(sched.body.data.toolsUsed).toContain('get_daily_schedule');

    // Multi-step doctor visit preparation + consent-saved memory
    const prep = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Sakhi, help me prepare for my doctor appointment tomorrow', context: { sessionId } },
    });
    expect(prep.status).toBe(200);
    expect(prep.body.data.toolsUsed).toContain('prepare_doctor_visit');
    expect(prep.body.data.reply).toContain('Recommended Questions');

    const savePrep = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Yes please save these notes', context: { sessionId } },
    });
    expect(savePrep.status).toBe(200);
    expect(savePrep.body.data.toolsUsed).toContain('save_user_memory');

    // Navigation: "Open my dashboard" & "Navigate to the settings page"
    const navDash = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Open my dashboard' },
    });
    expect(navDash.status).toBe(200);
    expect(navDash.body.data.actions[0].payload.path).toBe('/patient/dashboard');

    const navSettings = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Navigate to the settings page' },
    });
    expect(navSettings.status).toBe(200);
    expect(navSettings.body.data.actions[0].payload.path).toBe('/patient/profile');

    // Session persistence reload check
    const sessRes = await invokeApp('GET', `/api/sakhi/session?sessionId=${sessionId}`, { headers: auth });
    expect(sessRes.status).toBe(200);
    expect(sessRes.body.data.messages.length).toBeGreaterThan(4);
    expect(sessRes.body.data.memories.length).toBeGreaterThanOrEqual(1);

    // Unauthenticated booking / memory calls blocked
    const unauthBook = await executeRegisteredTool(
      'book_appointment',
      { doctorId: 'x', date: '2026-12-05', timeSlot: '10:00', confirmed: true },
      {}
    );
    expect(unauthBook.ok).toBe(false);
    expect(unauthBook.result.error).toContain('sign in');
  });

  it('Security & Honest Integration Errors: SSRF Webpage Guard, Honest Email Draft, and Search Unreachable Handling', async () => {
    // SSRF guard blocks localhost/private IP summarization
    const ssrfAttempt = await executeRegisteredTool(
      'summarize_webpage',
      { url: 'http://127.0.0.1:3001/api/health' },
      {}
    );
    expect(ssrfAttempt.ok).toBe(false);
    expect(ssrfAttempt.result.error).toContain('HTTPS');

    // Honest email draft without claiming SMTP delivery
    const draft = await executeRegisteredTool(
      'draft_email',
      { recipientEmail: 'doctor@example.com', subject: 'Report Follow-up', body: 'Sharing latest labs.' },
      {}
    );
    expect(draft.ok).toBe(true);
    expect(draft.result.smtpConnected).toBe(false);
    expect(draft.clientAction?.payload.summary).toContain('not configured');

    // Offline search reports failure cleanly rather than fabricating fake results
    const searchRes = await executeRegisteredTool('search_web_info', { query: 'diabetes metformin study' }, {});
    if (!searchRes.ok) {
      expect(searchRes.result.error).toContain('could not be reached');
    } else {
      expect(Array.isArray(searchRes.result.results)).toBe(true);
    }
  });

  it('Section 2, 4 & 9: Earliest Available Booking, Emergency tel:112 Dialer, Role Restriction & Unauthorized Access Guard', async () => {
    const auth = { Authorization: `Bearer ${patientToken}` };

    // 1. Emergency assistance triggers confirm_call with phone: '112' and never claims silent ambulance dispatch
    const emRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Call an ambulance' },
    });
    expect(emRes.status).toBe(200);
    expect(emRes.body.data.toolsUsed).toContain('emergency_dialer_112');
    expect(emRes.body.data.actions[0].type).toBe('confirm_call');
    expect(emRes.body.data.actions[0].payload.phone).toBe('112');
    expect(emRes.body.data.actions[0].payload.isEmergency).toBe(true);
    expect(emRes.body.data.reply.toLowerCase()).toContain('cannot silently place phone calls');

    // 2. Earliest available appointment automated search + 1 confirmation + DB verification
    const earlyAsk = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Sakhi, book me the earliest available doctor appointment' },
    });
    expect(earlyAsk.status).toBe(200);
    expect(earlyAsk.body.data.toolsUsed).toContain('get_user_profile');
    expect(earlyAsk.body.data.toolsUsed).toContain('find_earliest_appointment');
    expect(earlyAsk.body.data.taskState.pendingConfirmation?.kind).toBe('book_appointment');

    const earlyConfirm = await invokeApp('POST', '/api/sakhi/chat', {
      headers: auth,
      body: { message: 'Yes', context: { sessionId: earlyAsk.body.data.sessionId } },
    });
    expect(earlyConfirm.status).toBe(200);
    expect(earlyConfirm.body.data.toolsUsed).toContain('book_appointment');
    expect(earlyConfirm.body.data.reply).toContain('MED-');
    const bookedId = earlyConfirm.body.data.taskState.lastBookedAppointmentId;
    const saved = queryOne('SELECT id FROM appointments WHERE id = ?', [bookedId]);
    expect(saved).toBeDefined();

    // Clean up test booking
    await executeRegisteredTool(
      'cancel_appointment',
      { appointmentId: bookedId, confirmed: true },
      { userId: queryOne('SELECT patient_id FROM appointments WHERE id = ?', [bookedId]).patient_id }
    );

    // 3. Unauthorized access to another patient's medical records is strictly denied
    const unauthReportAccess = await executeRegisteredTool(
      'search_medical_reports',
      { patientId: 'other-patient-id-999', query: 'latest' },
      { userId: 'attacker-user-123', activeRole: 'guardian' }
    );
    expect(unauthReportAccess.ok).toBe(false);
    expect(unauthReportAccess.result.error.toLowerCase()).toContain('unauthorized');

    // 4. Role restriction blocks non-doctor from opening doctor-only portal page
    const wrongRoleNav = await executeRegisteredTool(
      'open_application_page',
      { pageKey: 'doctor_consultations' },
      { userId: 'pat-1', activeRole: 'patient' }
    );
    expect(wrongRoleNav.ok).toBe(false);
    expect(wrongRoleNav.result.error.toLowerCase()).toContain('restricted');
  });
});
