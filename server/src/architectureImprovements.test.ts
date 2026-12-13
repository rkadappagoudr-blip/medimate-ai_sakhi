import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import http from 'http';

process.env.DATABASE_PATH = ':memory:';

import { app, seedInitialData } from './index.js';
import { initializeDatabase, closeDatabase } from './db/index.js';
import {
  discoverAvailableModels,
  executeGeminiWithFallback,
  getRankedCandidateModels,
  isModelCompatibleWithTask,
  resetModelManagerForTesting,
  setCatalogFetcherForTesting,
  type DiscoveredGeminiModel,
} from './services/geminiModelManager.js';
import {
  geocodeManualLocation,
  reverseGeocodeCoordinates,
  suggestLocations,
  resetGeocodingStateForTesting,
} from './services/discovery/LocationSearchService.js';
import { normalizeUploadedMimeType } from './middleware/upload.js';
import { classifyMessageDomain } from './services/domainGuard.js';
import { extractDocumentTextAndConfidence } from './services/documents.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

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

describe('Architecture Improvements & P0/P1/P2 Verification', () => {
  let patientToken = '';
  let doctorToken = '';
  let guardianToken = '';
  let strangerToken = '';
  let patientId = '';
  let doctorId = '';

  beforeAll(async () => {
    await initializeDatabase();
    await seedInitialData();

    const patRes = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'patient@medimate.ai', password: 'Patient@123', role: 'patient' },
    });
    expect(patRes.status).toBe(200);
    patientToken = patRes.body.data.accessToken;
    patientId = patRes.body.data.user.id;

    const docRes = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'dr.sharma@medimate.ai', password: 'Doctor@123', role: 'doctor' },
    });
    expect(docRes.status).toBe(200);
    doctorToken = docRes.body.data.accessToken;
    doctorId = docRes.body.data.user.id;

    const guardRes = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'guardian@medimate.ai', password: 'Guardian@123', role: 'guardian' },
    });
    expect(guardRes.status).toBe(200);
    guardianToken = guardRes.body.data.accessToken;

    const regStranger = await invokeApp('POST', '/api/auth/register', {
      body: {
        email: 'unrelated.user@medimate.ai',
        password: 'StrongPassword@123',
        fullName: 'Unrelated Patient',
        role: 'patient',
      },
    });
    expect(regStranger.status).toBe(201);
    strangerToken = regStranger.body.data.accessToken;
  });

  afterAll(() => {
    resetModelManagerForTesting();
    resetGeocodingStateForTesting();
    closeDatabase();
  });

  beforeEach(() => {
    resetModelManagerForTesting();
    resetGeocodingStateForTesting();
  });

  it('dynamically discovers, filters incompatible models, ranks, and falls back without loops', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    const prevMaxAttempts = process.env.GEMINI_MAX_FALLBACK_ATTEMPTS;

    process.env.GEMINI_API_KEY = 'test-key-123';
    process.env.GEMINI_MODEL = 'auto';
    process.env.GEMINI_MAX_FALLBACK_ATTEMPTS = '3';

    const mockCatalog: DiscoveredGeminiModel[] = [
      { id: 'gemini-2.5-flash-preview-tts', name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
      { id: 'gemini-3-pro-image', name: 'models/gemini-3-pro-image', supportedGenerationMethods: ['generateContent'] },
      { id: 'gemma-4-31b-it', name: 'models/gemma-4-31b-it', supportedGenerationMethods: ['generateContent'] },
      { id: 'gemini-3.5-transcribe', name: 'models/gemini-3.5-transcribe', supportedGenerationMethods: ['generateContent'] },
      { id: 'gemini-2.5-flash-lite', name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { id: 'gemini-3.5-flash-lite', name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { id: 'gemini-3.5-flash', name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
      { id: 'text-embedding-004', name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    ];

    setCatalogFetcherForTesting(async () => mockCatalog);

    const discovered = await discoverAvailableModels();
    expect(discovered.length).toBe(8);

    // Incompatible models must be rejected for chat & OCR
    expect(isModelCompatibleWithTask(mockCatalog[0], 'chat')).toBe(false); // TTS
    expect(isModelCompatibleWithTask(mockCatalog[1], 'vision_ocr')).toBe(false); // Image gen
    expect(isModelCompatibleWithTask(mockCatalog[2], 'agent_tools')).toBe(false); // Gemma
    expect(isModelCompatibleWithTask(mockCatalog[3], 'chat')).toBe(false); // Transcribe only
    expect(isModelCompatibleWithTask(mockCatalog[3], 'audio_transcription')).toBe(true);
    expect(isModelCompatibleWithTask(mockCatalog[7], 'chat')).toBe(false); // embedContent only

    const chatCandidates = await getRankedCandidateModels('chat');
    expect(chatCandidates[0]).toBe('gemini-3.5-flash-lite');
    expect(chatCandidates).not.toContain('gemini-2.5-flash-preview-tts');
    expect(chatCandidates).not.toContain('gemini-3.5-transcribe');

    // Simulate 404 on first model -> automatic fallback to second healthy model
    const calledModels: string[] = [];
    const execResult = await executeGeminiWithFallback('chat', async model => {
      calledModels.push(model);
      if (model === 'gemini-3.5-flash-lite') {
        return { ok: false, httpStatus: 404, errorMessage: 'Model deprecated' };
      }
      return { ok: true, httpStatus: 200, data: `ok-from-${model}` };
    });

    expect(execResult.ok).toBe(true);
    expect(execResult.modelUsed).toBe('gemini-3.5-flash');
    expect(calledModels).toEqual(['gemini-3.5-flash-lite', 'gemini-3.5-flash']);

    // Subsequent selection automatically skips the cooled-down 404 model
    const afterCooldown = await getRankedCandidateModels('chat');
    expect(afterCooldown[0]).toBe('gemini-3.5-flash');

    // Verify bounded fallback prevents infinite retry loops when all models fail with 429
    resetModelManagerForTesting();
    setCatalogFetcherForTesting(async () => mockCatalog);
    const loopGuardCalled: string[] = [];
    const failResult = await executeGeminiWithFallback('chat', async model => {
      loopGuardCalled.push(model);
      return { ok: false, httpStatus: 429, errorMessage: 'Quota exceeded', retryable: true };
    });
    expect(failResult.ok).toBe(false);
    expect(loopGuardCalled.length).toBeLessThanOrEqual(3);
    expect(new Set(loopGuardCalled).size).toBe(loopGuardCalled.length);

    process.env.GEMINI_API_KEY = prevKey;
    process.env.GEMINI_MODEL = prevModel;
    process.env.GEMINI_MAX_FALLBACK_ATTEMPTS = prevMaxAttempts;
  });

  it('falls back to OpenStreetMap Nominatim when Google Geocoding returns REQUEST_DENIED and never uses Nominatim for autocomplete', async () => {
    const prevMapsKey = process.env.GOOGLE_MAPS_API_KEY;
    const origFetch = globalThis.fetch;
    process.env.GOOGLE_MAPS_API_KEY = 'fake-google-key-no-billing';

    const fetchedUrls: string[] = [];
    globalThis.fetch = (async (input: any) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.includes('maps.googleapis.com/maps/api/geocode')) {
        return new Response(
          JSON.stringify({
            status: 'REQUEST_DENIED',
            error_message: 'You must enable Billing on the Google Cloud Project.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('nominatim.openstreetmap.org/search')) {
        return new Response(
          JSON.stringify([
            {
              lat: '12.9784',
              lon: '77.6408',
              display_name: 'Indiranagar, Bengaluru, Karnataka, 560038, India',
              address: { suburb: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', postcode: '560038' },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('nominatim.openstreetmap.org/reverse')) {
        return new Response(
          JSON.stringify({
            display_name: 'Indiranagar, Bengaluru, Karnataka',
            address: { suburb: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', postcode: '560038' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('photon.komoot.io/api')) {
        return new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [77.6408, 12.9784] },
                properties: { name: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', postcode: '560038', country: 'India' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    try {
      // 1. Autocomplete must use Photon and NEVER call Nominatim
      const suggestions = await suggestLocations('Indiranagar');
      expect(suggestions.length).toBe(1);
      expect(suggestions[0].city).toBe('Bengaluru');
      expect(fetchedUrls.some(u => u.includes('nominatim.openstreetmap.org'))).toBe(false);
      expect(fetchedUrls.some(u => u.includes('photon.komoot.io'))).toBe(true);

      // 2. Explicit geocode falls back from Google REQUEST_DENIED to Nominatim
      const loc = await geocodeManualLocation('Indiranagar, Bengaluru');
      expect(loc).not.toBeNull();
      expect(loc?.city).toBe('Bengaluru');
      expect(loc?.pincode).toBe('560038');
      expect(fetchedUrls.some(u => u.includes('maps.googleapis.com/maps/api/geocode'))).toBe(true);
      expect(fetchedUrls.some(u => u.includes('nominatim.openstreetmap.org/search'))).toBe(true);

      // 3. Reverse geocode uses Nominatim cleanly while Google is in REQUEST_DENIED cooldown
      const label = await reverseGeocodeCoordinates(12.9784, 77.6408);
      expect(label).toContain('Indiranagar');
      expect(fetchedUrls.some(u => u.includes('nominatim.openstreetmap.org/reverse'))).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
      process.env.GOOGLE_MAPS_API_KEY = prevMapsKey;
    }
  });

  it('enforces consultation authorization and auth demo-alias hardening (P1/P2)', async () => {
    // 1. Auth hardening: prefix typos and weak passwords must fail
    const typoLogin = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'patient.someone@example.com', password: 'Patient@123' },
    });
    expect(typoLogin.status).toBe(401);

    const weakPwdLogin = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'patient@medimate.ai', password: 'password' },
    });
    expect(weakPwdLogin.status).toBe(401);

    // 2. Create real appointment + consultation, then verify GET /api/consultations/appointment/:id auth
    const date = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];
    const bookRes = await invokeApp('POST', '/api/appointments', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { doctorId, date, timeSlot: '15:00', consultationType: 'online', symptoms: 'Routine check' },
    });
    expect(bookRes.status).toBe(201);
    const apptId = bookRes.body.data.id;

    const consRes = await invokeApp('POST', '/api/consultations', {
      headers: { Authorization: `Bearer ${doctorToken}` },
      body: { appointmentId: apptId, patientId, diagnosis: 'Healthy', notes: 'Normal' },
    });
    expect(consRes.status).toBe(201);

    const strangerCons = await invokeApp('GET', `/api/consultations/appointment/${apptId}`, {
      headers: { Authorization: `Bearer ${strangerToken}` },
    });
    expect(strangerCons.status).toBe(403);

    const patientCons = await invokeApp('GET', `/api/consultations/appointment/${apptId}`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(patientCons.status).toBe(200);
    expect(patientCons.body.data.diagnosis).toBe('Healthy');

    const guardianCons = await invokeApp('GET', `/api/consultations/appointment/${apptId}`, {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    expect(guardianCons.status).toBe(200);
  });

  it('persists patient vitals & guardian care notes in DB and removes fake doctor queue/stats (P1/P2)', async () => {
    // 1. Patient vitals DB persistence
    const emptyVitals = await invokeApp('GET', '/api/patients/vitals', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(emptyVitals.status).toBe(200);
    expect(emptyVitals.body.data).toBeNull();

    const saveVitals = await invokeApp('POST', '/api/patients/vitals', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { bp: '118/76', pulse: '70', sugar: '92', spo2: '99', temp: '98.4' },
    });
    expect(saveVitals.status).toBe(201);

    const getVitals = await invokeApp('GET', '/api/patients/vitals', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(getVitals.status).toBe(200);
    expect(getVitals.body.data.bp).toBe('118/76');
    expect(getVitals.body.data.pulse).toBe('70');

    // 2. Guardian care notes DB persistence
    const addNote = await invokeApp('POST', '/api/guardians/care-notes', {
      headers: { Authorization: `Bearer ${guardianToken}` },
      body: { patientUserId: patientId, note: 'Verify evening BP log before dinner' },
    });
    expect(addNote.status).toBe(201);
    const noteId = addNote.body.data.id;

    const listNotes = await invokeApp('GET', `/api/guardians/care-notes/${patientId}`, {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    expect(listNotes.status).toBe(200);
    expect(listNotes.body.data.some((n: any) => n.id === noteId)).toBe(true);

    const delNote = await invokeApp('DELETE', `/api/guardians/care-notes/${noteId}`, {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    expect(delNote.status).toBe(200);

    // 3. Doctor queue & attendance stats contain no fake demo rows/counts for a fresh doctor
    const newDocReg = await invokeApp('POST', '/api/auth/register', {
      body: {
        email: 'fresh.doctor@medimate.ai',
        password: 'DoctorPassword@123',
        fullName: 'Dr. Fresh Clinician',
        role: 'doctor',
        specialization: 'Dermatologist',
      },
    });
    expect(newDocReg.status).toBe(201);
    const freshDocToken = newDocReg.body.data.accessToken;

    const docQueue = await invokeApp('GET', '/api/doctors/queue', {
      headers: { Authorization: `Bearer ${freshDocToken}` },
    });
    expect(docQueue.status).toBe(200);
    expect(docQueue.body.data).toEqual([]);

    const docStats = await invokeApp('GET', '/api/doctors/attendance-stats', {
      headers: { Authorization: `Bearer ${freshDocToken}` },
    });
    expect(docStats.status).toBe(200);
    expect(docStats.body.data.every((d: any) => d.totalAttended === 0)).toBe(true);
  });

  it('normalizes uploaded MIME types, extracts DOCX/TXT, accepts long checkup questions with report context, and supports documentId analysis', async () => {
    // 1. MIME normalization for octet-stream / parameterized headers
    expect(normalizeUploadedMimeType('application/octet-stream', 'checkup.docx')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    expect(normalizeUploadedMimeType('text/plain; charset=utf-8', 'notes.txt')).toBe('text/plain');
    expect(normalizeUploadedMimeType('application/octet-stream', 'scan.webp')).toBe('image/webp');

    // 2. Domain guard accepts multi-clause user input when a report is attached
    const longReportQ = classifyMessageDomain(
      'Can you go through all of these entries carefully and tell me what this means for my daily routine and travel next week',
      { hasActiveReport: true }
    );
    expect(longReportQ.category).toBe('MEDICAL_HEALTHCARE');

    // 3. Build a minimal valid DOCX ZIP in temp dir and verify extraction
    const xmlContent = Buffer.from(
      '<?xml version="1.0" encoding="UTF-8"?><w:document><w:body><w:p><w:r><w:t>Annual Checkup HbA1c: 6.1%</w:t></w:r></w:p></w:body></w:document>',
      'utf8'
    );
    const compressed = zlib.deflateRawSync(xmlContent);
    const fileName = Buffer.from('word/document.xml', 'utf8');
    const localHeader = Buffer.alloc(30 + fileName.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(xmlContent.length, 22);
    localHeader.writeUInt16LE(fileName.length, 26);
    fileName.copy(localHeader, 30);

    const centralHeader = Buffer.alloc(46 + fileName.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(xmlContent.length, 24);
    centralHeader.writeUInt16LE(fileName.length, 28);
    centralHeader.writeUInt32LE(0, 42);
    fileName.copy(centralHeader, 46);

    const cdOffset = localHeader.length + compressed.length;
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(centralHeader.length, 12);
    eocd.writeUInt32LE(cdOffset, 16);

    const docxBuffer = Buffer.concat([localHeader, compressed, centralHeader, eocd]);
    const tmpDocx = path.join(os.tmpdir(), `medimate-test-${Date.now()}.docx`);
    fs.writeFileSync(tmpDocx, docxBuffer);
    try {
      const extracted = await extractDocumentTextAndConfidence(
        tmpDocx,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      expect(extracted.extractedText).toContain('Annual Checkup HbA1c: 6.1%');
      expect(extracted.ocrConfidence).toBe('high');
    } finally {
      if (fs.existsSync(tmpDocx)) fs.unlinkSync(tmpDocx);
    }

    // 4. Upload a TXT health checkup via /api/sakhi/upload with custom user prompt and test documentId chat lookup
    const boundary = '----MediMateCheckupBoundary999';
    const checkupText = 'Comprehensive Health Checkup\nHemoglobin: 13.5 g/dL (12-16)\nFasting Glucose: 112 mg/dL (70-99 High)\nLDL Cholesterol: 138 mg/dL';
    const multipartBody = Buffer.from(
      [
        `--${boundary}`,
        'Content-Disposition: form-data; name="language"',
        '',
        'en',
        `--${boundary}`,
        'Content-Disposition: form-data; name="message"',
        '',
        'Analyze my annual health checkup values and tell me what needs attention',
        `--${boundary}`,
        'Content-Disposition: form-data; name="file"; filename="annual-checkup.txt"',
        'Content-Type: text/plain',
        '',
        checkupText,
        `--${boundary}--`,
        '',
      ].join('\r\n'),
      'utf8'
    );

    const upRes = await invokeApp('POST', '/api/sakhi/upload', {
      headers: {
        Authorization: `Bearer ${patientToken}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      body: multipartBody,
    });
    expect(upRes.status).toBe(201);
    const docId = upRes.body.data.attachment.documentId;
    const repId = upRes.body.data.attachment.reportId;
    expect(docId).toBeTruthy();
    expect(upRes.body.data.reportContext.extractedText).toContain('Fasting Glucose: 112 mg/dL');

    // Chat referencing documentId directly (from Documents Vault flow)
    const docChatRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'What was my fasting glucose in this checkup?',
        context: { documentId: docId },
        language: 'en',
      },
    });
    expect(docChatRes.status).toBe(200);
    expect(docChatRes.body.data.reply.length).toBeGreaterThan(10);

    // Re-summarize report endpoint
    const sumRes = await invokeApp('POST', `/api/reports/${repId}/summarize`, {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'en' },
    });
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.aiSummary).toBeTruthy();

    // Clean up report & physical upload file
    const delRep = await invokeApp('DELETE', `/api/reports/${repId}`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(delRep.status).toBe(200);
  });
});
