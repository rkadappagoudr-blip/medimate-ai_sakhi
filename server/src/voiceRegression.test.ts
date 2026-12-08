import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import http from 'http';

process.env.DATABASE_PATH = ':memory:';

import { app, seedInitialData } from './index.js';
import { initializeDatabase, closeDatabase } from './db/index.js';
import { classifyMessageDomain } from './services/domainGuard.js';
import {
  VoiceStateManager,
  canTransitionVoiceState,
  mapCanonicalToLegacyVoiceState,
  matchWakeText,
  matchWakeWordInResults,
} from '../../client/src/services/voiceStateManager.js';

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

describe('Sakhi Critical Recovery & Voice Pipeline Regression Suite (Phase 8)', () => {
  let patientToken = '';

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

  it('TEST 1 & 6: Centralized VoiceStateManager enforces full pipeline transitions and blocks overlapping sessions', () => {
    const mgr = new VoiceStateManager();
    expect(mgr.state).toBe('IDLE');
    expect(mapCanonicalToLegacyVoiceState(mgr.state, mgr.sessionMode)).toBe('idle');

    // Invalid jump IDLE -> TRANSCRIBING must be rejected
    expect(canTransitionVoiceState('IDLE', 'TRANSCRIBING')).toBe(false);
    expect(mgr.transition('TRANSCRIBING', 'invalid_jump')).toBe(false);
    expect(mgr.state).toBe('IDLE');

    // Allocate wake session
    const wakeSession = mgr.allocateSession('wake');
    expect(mgr.transition('INITIALIZING', 'arm_wake')).toBe(true);
    expect(mgr.transition('WAITING_FOR_WAKE_WORD', 'wake_active')).toBe(true);
    expect(mapCanonicalToLegacyVoiceState(mgr.state, mgr.sessionMode)).toBe('wake_listening');

    // Handoff to query session invalidates wake session synchronously
    const querySession = mgr.allocateSession('query');
    expect(mgr.isSessionCurrent(wakeSession)).toBe(false);
    expect(mgr.isSessionCurrent(querySession)).toBe(true);

    expect(mgr.transition('LISTENING', 'query_started')).toBe(true);
    expect(mgr.transition('RECORDING', 'speech_detected')).toBe(true);
    expect(mgr.transition('TRANSCRIBING', 'stt_verify')).toBe(true);
    expect(mgr.transition('PROCESSING', 'ai_submit', { sessionMode: 'none' })).toBe(true);
    expect(mgr.transition('SPEAKING', 'tts_started')).toBe(true);
    expect(mgr.transition('IDLE', 'tts_finished', { sessionMode: 'none' })).toBe(true);

    // Re-arm wake word cleanly after cycle
    mgr.allocateSession('wake');
    expect(mgr.transition('INITIALIZING', 'rearm_wake')).toBe(true);
    expect(mgr.transition('WAITING_FOR_WAKE_WORD', 'rearmed')).toBe(true);
  });

  it('TEST 2, 8 & 9: Matches "Hey Sakhi" across direct phrases, split chunks, alternatives, Kannada, and reload reset', () => {
    // Direct match
    expect(matchWakeText('Hey Sakhi').matched).toBe(true);
    expect(matchWakeText('ok sakhi').matched).toBe(true);
    expect(matchWakeText('ಹೇ ಸಖಿ').matched).toBe(true);

    // Split across two Web Speech results: ["Hey"] followed by ["Sakhi"]
    const splitResults = [
      { isFinal: true, length: 1, 0: { transcript: 'Hey' } },
      { isFinal: false, length: 1, 0: { transcript: 'Sakhi' } },
    ];
    const splitMatch = matchWakeWordInResults(splitResults);
    expect(splitMatch.matched).toBe(true);
    expect(splitMatch.matchedPhrase.toLowerCase()).toContain('sakhi');

    // Matched inside Web Speech alternative [1] when primary [0] slightly misheard
    const altResults = [
      {
        isFinal: true,
        length: 3,
        0: { transcript: 'hey sock key' },
        1: { transcript: 'hey saki' },
        2: { transcript: 'hey sakhi' },
      },
    ];
    const altMatch = matchWakeWordInResults(altResults);
    expect(altMatch.matched).toBe(true);

    // Inline query following wake word preserves trailing speech verbatim
    const inlineResults = [
      {
        isFinal: true,
        length: 1,
        0: { transcript: "Hey Sakhi I'm not feeling better today I'm feeling nauseous" },
      },
    ];
    const inlineMatch = matchWakeWordInResults(inlineResults);
    expect(inlineMatch.matched).toBe(true);
    expect(inlineMatch.trailingQuery).toBe("I'm not feeling better today I'm feeling nauseous");

    // Simulate Stop/Cancel & Reset -> clean re-init (TEST 8 & TEST 9)
    const mgr = new VoiceStateManager();
    mgr.allocateSession('query');
    mgr.transition('LISTENING', 'active_query');
    mgr.reset('reload_or_stop');
    expect(mgr.state).toBe('IDLE');
    expect(mgr.sessionMode).toBe('none');
    mgr.allocateSession('wake');
    expect(mgr.transition('INITIALIZING', 'reinit_after_reset')).toBe(true);
    expect(mgr.transition('WAITING_FOR_WAKE_WORD', 'active_after_reset')).toBe(true);
  });

  it('TEST 3 & 4: Preserves symptom negation meaning and maintains Sakhi healthcare-only identity', async () => {
    // TEST 3: Negation clinical symptom message passes domain guard cleanly
    const symptomClass = classifyMessageDomain("I'm not feeling better today. I'm feeling nauseous.");
    expect(symptomClass.category).toBe('MEDICAL_HEALTHCARE');

    // TEST 4: Identity response for "How are you?"
    const howAreYouRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'How are you?' },
    });
    expect(howAreYouRes.status).toBe(200);
    expect(howAreYouRes.body.data.domainCategory).toBe('HEALTH_SMALL_TALK');
    expect(howAreYouRes.body.data.reply).toContain('Sakhi');

    // Ensure non-medical queries including word "book" are still strictly rejected
    const nonMedBook = classifyMessageDomain('Recommend a good fiction book for weekend reading');
    expect(nonMedBook.category).toBe('NON_MEDICAL');

    const nonMedCricket = classifyMessageDomain('Who won yesterday IPL cricket match?');
    expect(nonMedCricket.category).toBe('NON_MEDICAL');
  });

  it('TEST 5, 6 & 7: Preserves appointment discovery flow and follow-up medical context continuity', async () => {
    // Turn 1: Initiate booking
    const turn1 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'I want to book an appointment' },
    });
    expect(turn1.status).toBe(200);
    expect(turn1.body.data.discoveryState?.stage).toBe('analyzing_symptoms');

    // Turn 2: Provide symptom -> advances to awaiting_location & emits request_location_choice
    const turn2 = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'I have fever and headache since yesterday',
        context: {
          discoveryState: turn1.body.data.discoveryState,
          history: [
            { sender: 'user', text: 'I want to book an appointment' },
            { sender: 'sakhi', text: turn1.body.data.reply },
          ],
        },
      },
    });
    expect(turn2.status).toBe(200);
    expect(turn2.body.data.discoveryState?.stage).toBe('awaiting_location');
    expect(turn2.body.data.discoveryState?.identifiedSpecialty).toBe('General Physician');
    expect(turn2.body.data.actions.some((a: any) => a.type === 'request_location_choice')).toBe(true);

    // Turn 3: Follow-up medical question after showing results keeps conversation context cleanly
    const turn3Class = classifyMessageDomain('What home precautions should I take while waiting?', {
      history: [
        { sender: 'user', text: 'I have fever and headache since yesterday' },
        { sender: 'sakhi', text: turn2.body.data.reply },
      ],
    });
    expect(turn3Class.category).toBe('MEDICAL_HEALTHCARE');
  });

  it('TEST 10: Error transitions record diagnostics and recover gracefully to wake listening', () => {
    const mgr = new VoiceStateManager();
    mgr.allocateSession('query');
    mgr.transition('INITIALIZING', 'mic_open');
    expect(mgr.transition('ERROR', 'mic_denied', { error: 'NotAllowedError' })).toBe(true);
    expect(mgr.state).toBe('ERROR');
    expect(mgr.lastError).toBe('NotAllowedError');

    // Graceful recovery back to IDLE and WAITING_FOR_WAKE_WORD
    mgr.reset('recovered_after_permission');
    expect(mgr.state).toBe('IDLE');
    expect(mgr.lastError).toBeNull();
    mgr.allocateSession('wake');
    expect(mgr.transition('INITIALIZING', 'rearm')).toBe(true);
    expect(mgr.transition('WAITING_FOR_WAKE_WORD', 'rearmed')).toBe(true);
  });

  it('Agentic Execution & Barge-In: executes authorized app actions, DB tools, and SPEAKING -> LISTENING interruption', async () => {
    // 1. State machine allows instant interruption SPEAKING -> LISTENING
    const mgr = new VoiceStateManager();
    mgr.allocateSession('barge_in');
    expect(mgr.transition('SPEAKING', 'tts_started', { force: true, sessionMode: 'barge_in' })).toBe(true);
    mgr.allocateSession('query');
    expect(mgr.transition('LISTENING', 'barge_in_wake_handoff', { force: true, sessionMode: 'query' })).toBe(true);

    // 2. Navigate app action via authorized tool
    const navRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'Open my medical reports' },
    });
    expect(navRes.status).toBe(200);
    expect(navRes.body.data.toolsUsed).toContain('open_application_page');
    expect(navRes.body.data.actions[0].type).toBe('navigate_app');
    expect(navRes.body.data.actions[0].payload.path).toBe('/patient/reports');

    // 3. Create reminder -> Retrieve reminders -> Delete reminder (persisted DB execution)
    const remCreate = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'Remind me to take vitamin D at 8:00 pm' },
    });
    expect(remCreate.status).toBe(200);
    expect(remCreate.body.data.toolsUsed).toContain('create_reminder');

    const remList = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'Show my reminders' },
    });
    expect(remList.status).toBe(200);
    expect(remList.body.data.toolsUsed).toContain('get_reminders');
    expect(remList.body.data.reply.toLowerCase()).toContain('vitamin d');

    const remDeleteAsk = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'Delete my vitamin D reminder' },
    });
    expect(remDeleteAsk.status).toBe(200);
    expect(remDeleteAsk.body.data.taskState?.pendingConfirmation?.kind).toBe('delete_reminder');

    const remDeleteConfirm = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'Yes', context: { sessionId: remDeleteAsk.body.data.sessionId } },
    });
    expect(remDeleteConfirm.status).toBe(200);
    expect(remDeleteConfirm.body.data.toolsUsed).toContain('delete_reminder');

    // 4. Medications lookup tool
    const medRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'What are my active medications?' },
    });
    expect(medRes.status).toBe(200);
    expect(medRes.body.data.toolsUsed).toContain('get_medications');
  });
});
