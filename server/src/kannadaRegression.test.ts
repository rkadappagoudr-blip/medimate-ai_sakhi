import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import http from 'http';

process.env.DATABASE_PATH = ':memory:';

import { app, seedInitialData } from './index.js';
import { initializeDatabase, closeDatabase } from './db/index.js';
import { classifyMessageDomain, normalizeKannadaMedicalInput, resolveSakhiLanguage } from './services/domainGuard.js';
import { generateReportSummary } from './services/ai.js';
import { transcribeAudioWithGemini } from './services/speech.js';
import { resetModelManagerForTesting, setCatalogFetcherForTesting } from './services/geminiModelManager.js';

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

function hasKannadaScript(text: string): boolean {
  return /[\u0C80-\u0CFF]/.test(text || '');
}

function assertNotEnglishFallback(text: string): void {
  expect(text).not.toMatch(/Sorry,\s*I'm not getting/i);
  expect(text).not.toMatch(/Sorry,\s*I didn't catch that/i);
  expect(text).not.toMatch(/I'm Sakhi, your AI healthcare companion/i);
  expect(text).not.toMatch(/MediMate Sakhi Clinical Guidance/i);
}

describe('Sakhi Kannada Language Consistency & Conversation Understanding', () => {
  let patientToken = '';
  let prevGeminiKey: string | undefined;
  let prevGoogleKey: string | undefined;

  beforeAll(async () => {
    prevGeminiKey = process.env.GEMINI_API_KEY;
    prevGoogleKey = process.env.GOOGLE_API_KEY;
    process.env.GEMINI_API_KEY = '';
    process.env.GOOGLE_API_KEY = '';

    await initializeDatabase();
    await seedInitialData();

    const loginRes = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'patient@medimate.ai', password: 'Patient@123', role: 'patient' },
    });
    expect(loginRes.status).toBe(200);
    patientToken = loginRes.body.data.accessToken;
  });

  afterAll(() => {
    process.env.GEMINI_API_KEY = prevGeminiKey;
    process.env.GOOGLE_API_KEY = prevGoogleKey;
    closeDatabase();
  });

  it('1. Maintains Kannada-only conversation across five consecutive messages', async () => {
    const resetRes = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'kn' },
    });
    expect(resetRes.status).toBe(200);
    const sessionId = resetRes.body.data.id;

    const prompts = [
      'ನಮಸ್ಕಾರ ಸಖಿ',
      'ನನಗೆ ತಲೆ ನೋವು ಇದೆ. ಏನು ಮಾಡಬೇಕು?',
      'ನಿನ್ನೆಯಿಂದ ಜ್ವರ ಕೂಡ ಇದೆ',
      'ಊಟ ಮಾಡಿದ ಮೇಲೆ ಹೊಟ್ಟೆ ನೋವು ಆಗುತ್ತಿದೆ',
      'ನನಗೆ ಸ್ವಲ್ಪ ತಲೆ ಸುತ್ತುತ್ತಿದೆ, ವೈದ್ಯರನ್ನು ಯಾವಾಗ ಭೇಟಿ ಮಾಡಬೇಕು?',
    ];

    const history: Array<{ sender: 'user' | 'sakhi'; text: string }> = [];
    for (const msg of prompts) {
      const res = await invokeApp('POST', '/api/sakhi/chat', {
        headers: { Authorization: `Bearer ${patientToken}` },
        body: {
          message: msg,
          language: 'kn',
          context: { sessionId, history },
        },
      });
      expect(res.status).toBe(200);
      expect(res.body.data.language).toBe('kn');
      const reply = String(res.body.data.reply || '');
      expect(hasKannadaScript(reply)).toBe(true);
      assertNotEnglishFallback(reply);
      history.push({ sender: 'user', text: msg }, { sender: 'sakhi', text: reply });
    }
  });

  it('2. Understands Roman Kannada across five symptom messages without switching to English', async () => {
    const resetRes = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'kn' },
    });
    const sessionId = resetRes.body.data.id;

    const romanKannadaCases = [
      { prompt: 'Nange thale novu ide, en madli?', expectedTopic: /ತಲೆನೋವು|ತಲೆ\s*ನೋವು/ },
      { prompt: 'Nanage ninne inda jwara ide.', expectedTopic: /ಜ್ವರ/ },
      { prompt: 'Oota madida mele hotte novu agtha ide.', expectedTopic: /ಹೊಟ್ಟೆ ನೋವು|ಹೊಟ್ಟೆ/ },
      { prompt: 'Nange swalpa nausea agtha ide.', expectedTopic: /ವಾಕರಿಕೆ/ },
      { prompt: 'Nanage tale sutththa ide.', expectedTopic: /ತಲೆಸುತ್ತು|ತಲೆ\s*ಸುತ್ತು/ },
    ];

    const history: Array<{ sender: 'user' | 'sakhi'; text: string }> = [];
    for (const tc of romanKannadaCases) {
      const cls = classifyMessageDomain(tc.prompt, { language: 'kn', history });
      expect(cls.category).toBe('MEDICAL_HEALTHCARE');

      const res = await invokeApp('POST', '/api/sakhi/chat', {
        headers: { Authorization: `Bearer ${patientToken}` },
        body: {
          message: tc.prompt,
          language: 'kn',
          context: { sessionId, history },
        },
      });
      expect(res.status).toBe(200);
      expect(res.body.data.language).toBe('kn');
      expect(res.body.data.domainCategory).toBe('MEDICAL_HEALTHCARE');
      const reply = String(res.body.data.reply || '');
      expect(hasKannadaScript(reply)).toBe(true);
      expect(reply).toMatch(tc.expectedTopic);
      assertNotEnglishFallback(reply);
      history.push({ sender: 'user', text: tc.prompt }, { sender: 'sakhi', text: reply });
    }
  });

  it('infers response language and recognizes common Kannada transliteration variants', async () => {
    const resetRes = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'kn' },
    });
    const sessionId = resetRes.body.data.id;
    const cases = [
      { message: 'Nange thale novthide en madli?', selectedLanguage: 'en', topic: /ತಲೆನೋವು|ತಲೆ\s*ನೋವು/ },
      { message: 'Nanage jwara bandide.', selectedLanguage: 'en', topic: /ಜ್ವರ/ },
      { message: 'Nange sustha agtilla.', selectedLanguage: 'en', topic: /ಸುಸ್ತು|ಅಸ್ವಸ್ಥತೆ/ },
      { message: 'Nange hotte novu ide.', selectedLanguage: 'en', topic: /ಹೊಟ್ಟೆ/ },
      { message: 'Nange ivattu tumba nausea agtide.', selectedLanguage: 'en', topic: /ವಾಕರಿಕೆ/ },
      { message: 'ನನಗೆ ತಲೆ ನೋವು ಇದೆ. ಏನು ಮಾಡಬೇಕು?', selectedLanguage: 'en', topic: /ತಲೆನೋವು|ತಲೆ\s*ನೋವು/ },
      {
        message: 'I have a mild headache and fever since yesterday.',
        selectedLanguage: 'kn',
        topic: /headache|fever/i,
      },
      {
        message: 'Nange headache ide, swalpa nausea kooda agtha ide.',
        selectedLanguage: 'en',
        topic: /ವಾಕರಿಕೆ/,
      },
    ];

    for (const testCase of cases) {
      const expectedLanguage = resolveSakhiLanguage(testCase.message, testCase.selectedLanguage as 'en' | 'kn');
      const response = await invokeApp('POST', '/api/sakhi/chat', {
        headers: { Authorization: `Bearer ${patientToken}` },
        body: {
          message: testCase.message,
          language: testCase.selectedLanguage,
          context: { sessionId },
        },
      });

      expect(response.status).toBe(200);
      expect(expectedLanguage).toBe(response.body.data.language);
      expect(response.body.data.domainCategory).toBe('MEDICAL_HEALTHCARE');
      expect(response.body.data.reply).toMatch(testCase.topic);
    }

    expect(normalizeKannadaMedicalInput('Nange thale novthide')).toContain('headache');
    expect(normalizeKannadaMedicalInput('Nange sustha agtilla')).toContain('fatigue');
  });

  it('3. Handles Kannada-English mixed (Kanglish) medical conversation consistently in Kannada', async () => {
    const mixedMessages = [
      'Nange headache ide, swalpa nausea kooda agtha ide.',
      'Fever illa, aadre morning inda swalpa dizzy feel agtha ide.',
      'Swalpa BP check madbeku antha ide, en advice kodthira?',
    ];

    const history: Array<{ sender: 'user' | 'sakhi'; text: string }> = [];
    for (const msg of mixedMessages) {
      const res = await invokeApp('POST', '/api/sakhi/chat', {
        headers: { Authorization: `Bearer ${patientToken}` },
        body: { message: msg, language: 'kn', context: { history } },
      });
      expect(res.status).toBe(200);
      expect(res.body.data.language).toBe('kn');
      const reply = String(res.body.data.reply || '');
      expect(hasKannadaScript(reply)).toBe(true);
      assertNotEnglishFallback(reply);
      history.push({ sender: 'user', text: msg }, { sender: 'sakhi', text: reply });
    }
  });

  it('4. Preserves English conversation cleanly without switching to Kannada', async () => {
    const resetRes = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'en' },
    });
    const sessionId = resetRes.body.data.id;

    const res = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'I have a mild headache and fever since yesterday.',
        language: 'en',
        context: { sessionId },
      },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.language).toBe('en');
    const reply = String(res.body.data.reply || '');
    expect(hasKannadaScript(reply)).toBe(false);
    expect(reply.length).toBeGreaterThan(30);
  });

  it('5. Supports explicit English-to-Kannada switching and continues in Kannada', async () => {
    const enReset = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'en' },
    });
    const enSessionId = enReset.body.data.id;

    const switchRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'Please switch to Kannada',
        language: 'en',
        context: { sessionId: enSessionId },
      },
    });
    expect(switchRes.status).toBe(200);
    expect(switchRes.body.data.language).toBe('kn');
    expect(switchRes.body.data.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'switch_language', payload: { language: 'kn' } }),
      ])
    );
    expect(hasKannadaScript(switchRes.body.data.reply)).toBe(true);

    const knSessionId = switchRes.body.data.sessionId;
    const followUpRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'Nange hotte novu agtha ide',
        context: { sessionId: knSessionId }, // intentionally omit language to test session retention
      },
    });
    expect(followUpRes.status).toBe(200);
    expect(followUpRes.body.data.language).toBe('kn');
    expect(hasKannadaScript(followUpRes.body.data.reply)).toBe(true);
    assertNotEnglishFallback(followUpRes.body.data.reply);
  });

  it('6. Supports explicit Kannada-to-English switching and continues in English', async () => {
    const knReset = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'kn' },
    });
    const knSessionId = knReset.body.data.id;

    const switchRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'Switch to English please',
        language: 'kn',
        context: { sessionId: knSessionId },
      },
    });
    expect(switchRes.status).toBe(200);
    expect(switchRes.body.data.language).toBe('en');
    expect(switchRes.body.data.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'switch_language', payload: { language: 'en' } }),
      ])
    );
    expect(hasKannadaScript(switchRes.body.data.reply)).toBe(false);

    const enSessionId = switchRes.body.data.sessionId;
    const followUpRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'I have a cough and sore throat',
        language: 'en',
        context: { sessionId: enSessionId },
      },
    });
    expect(followUpRes.status).toBe(200);
    expect(followUpRes.body.data.language).toBe('en');
    expect(hasKannadaScript(followUpRes.body.data.reply)).toBe(false);
  });

  it('7. Returns Kannada fallback messages on transcription failures and unclear Kannada inputs', async () => {
    // 7a. Empty / too-short audio in Kannada
    const emptyResult = await transcribeAudioWithGemini(Buffer.from('tiny'), 'audio/webm', 'kn');
    expect(emptyResult.unclear).toBe(true);
    expect(emptyResult.language).toBe('kn');
    expect(emptyResult.errorCode).toBe('empty_audio');
    expect(hasKannadaScript(emptyResult.reason || '')).toBe(true);

    // 7b. Unsupported audio MIME type in Kannada
    const unsupportedResult = await transcribeAudioWithGemini(Buffer.alloc(2400, 1), 'text/plain', 'kn');
    expect(unsupportedResult.unclear).toBe(true);
    expect(unsupportedResult.language).toBe('kn');
    expect(unsupportedResult.errorCode).toBe('unsupported_audio');
    expect(hasKannadaScript(unsupportedResult.reason || '')).toBe(true);

    // 7c. Provider unavailable in Kannada (valid audio size, no Gemini key)
    const providerResult = await transcribeAudioWithGemini(Buffer.alloc(2400, 1), 'audio/webm', 'kn');
    expect(providerResult.unclear).toBe(true);
    expect(providerResult.language).toBe('kn');
    expect(providerResult.provider).toBe('unavailable');
    expect(providerResult.errorCode).toBe('provider_unavailable');
    expect(hasKannadaScript(providerResult.reason || '')).toBe(true);

    // 7d. HTTP /transcribe without file preserves language=kn error
    const noAudioRes = await invokeApp('POST', '/api/sakhi/transcribe', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'kn' },
    });
    expect(noAudioRes.status).toBe(400);
    expect(noAudioRes.body.language).toBe('kn');
    expect(hasKannadaScript(noAudioRes.body.error)).toBe(true);

    // 7e. Unclear/empty chat input in Kannada returns Kannada fallback, never English
    const unclearChatRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: '...', language: 'kn' },
    });
    expect(unclearChatRes.status).toBe(200);
    expect(unclearChatRes.body.data.language).toBe('kn');
    expect(unclearChatRes.body.data.domainCategory).toBe('AMBIGUOUS_OR_UNCLEAR');
    expect(hasKannadaScript(unclearChatRes.body.data.reply)).toBe(true);
    assertNotEnglishFallback(unclearChatRes.body.data.reply);

    // 7f. Non-medical query in Kannada returns Kannada refusal, never English
    const nonMedRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'Ninne IPL cricket match yaaru gedru?', language: 'en' },
    });
    expect(nonMedRes.status).toBe(200);
    expect(nonMedRes.body.data.language).toBe('kn');
    expect(nonMedRes.body.data.domainCategory).toBe('NON_MEDICAL');
    expect(hasKannadaScript(nonMedRes.body.data.reply)).toBe(true);
    assertNotEnglishFallback(nonMedRes.body.data.reply);
  });

  it('verifies Kannada speech transcription without translating the transcript', async () => {
    const previousKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-key';
    resetModelManagerForTesting();
    setCatalogFetcherForTesting(async () => [
      { id: 'gemini-1.5-flash', name: 'models/gemini-1.5-flash', supportedGenerationMethods: ['generateContent'] },
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        transcript: 'ನನಗೆ ತಲೆ ನೋವು ಇದೆ',
                        confidence: 0.96,
                        unclear: false,
                      }),
                    },
                  ],
                },
              },
            ],
          }),
      }))
    );

    try {
      const result = await transcribeAudioWithGemini(Buffer.alloc(2400, 1), 'audio/webm', 'en');
      expect(result.transcript).toBe('ನನಗೆ ತಲೆ ನೋವು ಇದೆ');
      expect(result.language).toBe('kn');
      expect(result.unclear).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      process.env.GEMINI_API_KEY = previousKey;
      resetModelManagerForTesting();
    }
  });

  it('8. Handles Kannada medical report upload and Kannada follow-up questions', async () => {
    const boundary = '----MediMateKannadaReport999';
    const reportText = 'Lipid Profile\nTotal Cholesterol: 225 mg/dL (Desirable <200)\nFasting Glucose: 118 mg/dL (70-99 High)';
    const multipartBody = Buffer.from(
      [
        `--${boundary}`,
        'Content-Disposition: form-data; name="language"',
        '',
        'kn',
        `--${boundary}`,
        'Content-Disposition: form-data; name="file"; filename="kannada-checkup.txt"',
        'Content-Type: text/plain',
        '',
        reportText,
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
    expect(upRes.body.data.language).toBe('kn');
    expect(hasKannadaScript(upRes.body.data.reply)).toBe(true);
    assertNotEnglishFallback(upRes.body.data.reply);
    expect(upRes.body.data.reportContext.aiSummaryEn).toContain('225 mg/dL');
    expect(upRes.body.data.reportContext.aiSummaryKn).toContain('225 mg/dL');
    expect(hasKannadaScript(upRes.body.data.reportContext.aiSummaryKn)).toBe(true);
    expect(upRes.body.data.reply).toContain('Simple Explanation (English):');
    expect(upRes.body.data.reply).toContain('ಸರಳ ವಿವರಣೆ (ಕನ್ನಡ):');

    const sessionId = upRes.body.data.sessionId;
    const reportId = upRes.body.data.attachment.reportId;
    const documentId = upRes.body.data.attachment.documentId;
    const storedReports = await invokeApp('GET', '/api/reports', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    const storedReport = storedReports.body.data.find((report: any) => report.id === reportId);
    expect(storedReport.aiSummaryEn).toContain('225 mg/dL');
    expect(storedReport.aiSummaryKn).toContain('225 mg/dL');

    const followUpRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'Ee report alli sugar level jaasti idya?',
        language: 'kn',
        context: { sessionId, documentId },
      },
    });
    expect(followUpRes.status).toBe(200);
    expect(followUpRes.body.data.language).toBe('kn');
    expect(hasKannadaScript(followUpRes.body.data.reply)).toBe(true);
    assertNotEnglishFallback(followUpRes.body.data.reply);

    const delRes = await invokeApp('DELETE', `/api/reports/${reportId}`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(delRes.status).toBe(200);
  });

  it('summarizes medical report values in Kannada and English without changing units', async () => {
    const reportText =
      'Lipid Profile\nTotal Cholesterol: 225 mg/dL (Desirable <200)\nFasting Glucose: 118 mg/dL (70-99 High)';

    const kannada = await generateReportSummary(reportText, 'Annual Lab Report', { language: 'kn' });
    expect(hasKannadaScript(kannada.summary)).toBe(true);
    expect(kannada.summaryEn).toContain('225 mg/dL');
    expect(kannada.summaryKn).toContain('225 mg/dL');
    expect(kannada.summary).toBe(kannada.summaryKn);
    expect(kannada.findings).toContain('Total Cholesterol: 225 mg/dL (Desirable <200)');
    expect(kannada.findings).toContain('Fasting Glucose: 118 mg/dL (70-99 High)');

    const english = await generateReportSummary(reportText, 'Annual Lab Report', { language: 'en' });
    expect(hasKannadaScript(english.summary)).toBe(false);
    expect(english.summary).toBe(english.summaryEn);
    expect(english.summaryEn).toContain('225 mg/dL');
    expect(english.summaryKn).toContain('225 mg/dL');
    expect(english.findings).toContain('Total Cholesterol: 225 mg/dL (Desirable <200)');
    expect(english.findings).toContain('Fasting Glucose: 118 mg/dL (70-99 High)');
  });

  it('parses Gemini report output into concise parallel English and Kannada summaries', async () => {
    const previousKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-key';
    resetModelManagerForTesting();
    setCatalogFetcherForTesting(async () => [
      { id: 'gemini-1.5-flash', name: 'models/gemini-1.5-flash', supportedGenerationMethods: ['generateContent'] },
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: [
                        'SUMMARY_EN:',
                        'Fasting glucose is 118.4 mg/dL, above the stated 70-99 mg/dL range. This is a reported finding, not a diagnosis.',
                        '',
                        'SUMMARY_KN:',
                        'ಉಪವಾಸದ ಗ್ಲೂಕೋಸ್ 118.4 mg/dL ಆಗಿದ್ದು, ವರದಿಯ 70-99 mg/dL ಮಿತಿಗಿಂತ ಹೆಚ್ಚಿದೆ. ಇದು ವರದಿಯ ಅಂಶ ಮಾತ್ರ, ರೋಗನಿರ್ಣಯವಲ್ಲ.',
                        '',
                        'FINDINGS:',
                        'Fasting glucose: 118.4 mg/dL (Reference: 70-99 mg/dL) HIGH',
                      ].join('\n'),
                    },
                  ],
                },
              },
            ],
          }),
      }))
    );

    try {
      const result = await generateReportSummary(
        'Fasting glucose: 118.4 mg/dL (Reference: 70-99 mg/dL) HIGH',
        'Glucose Report',
        { language: 'kn' }
      );
      expect(result.summary).toBe(result.summaryKn);
      expect(result.summaryEn).toContain('118.4 mg/dL');
      expect(result.summaryKn).toContain('118.4 mg/dL');
      expect(result.summaryEn).toContain('70-99 mg/dL');
      expect(result.summaryKn).toContain('70-99 mg/dL');
      expect(result.findings).toContain('118.4 mg/dL (Reference: 70-99 mg/dL) HIGH');
      expect(hasKannadaScript(result.summaryKn)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      process.env.GEMINI_API_KEY = previousKey;
      resetModelManagerForTesting();
    }
  });

  it('keeps long-report decimal values, units, abnormal flags, and ranges in both summaries and findings', async () => {
    const reportText = [
      'Comprehensive Metabolic Panel',
      ...Array.from({ length: 28 }, (_, index) => `Test ${index + 1}: ${index + 0.1} mmol/L (Reference: 0.0-20.0)`),
      'HbA1c: 7.25 % (Reference: 4.0-5.6) HIGH',
      'Vitamin D: 18.6 ng/mL (Reference: 30-100) LOW',
    ].join('\n');

    const result = await generateReportSummary(reportText, 'Long Report', { language: 'en' });
    for (const summary of [result.summaryEn, result.summaryKn, result.findings]) {
      expect(summary).toContain('7.25 %');
      expect(summary).toContain('18.6 ng/mL');
      expect(summary).toContain('4.0-5.6');
      expect(summary).toContain('30-100');
    }
    expect(result.summaryKn).toMatch(/ವರದಿ|ವೈದ್ಯರೊಂದಿಗೆ/);
    expect(result.findings).toContain('Vitamin D: 18.6 ng/mL (Reference: 30-100) LOW');
  });

  it('9. Retains selected language in persisted conversation history and session list', async () => {
    const resetRes = await invokeApp('POST', '/api/sakhi/session/reset', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { language: 'kn' },
    });
    expect(resetRes.status).toBe(200);
    const knSessionId = resetRes.body.data.id;

    const chatRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'Nange thale novu ide, en madli?',
        language: 'kn',
        context: { sessionId: knSessionId },
      },
    });
    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.sessionId).toBe(knSessionId);
    expect(chatRes.body.data.language).toBe('kn');

    // Reload session and verify language metadata & messages retained
    const getSessionRes = await invokeApp('GET', `/api/sakhi/session?sessionId=${knSessionId}&language=kn`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(getSessionRes.status).toBe(200);
    expect(getSessionRes.body.data.language).toBe('kn');
    expect(getSessionRes.body.data.messages.length).toBeGreaterThanOrEqual(2);
    expect(getSessionRes.body.data.messages[0].text).toContain('Nange thale novu ide');
    expect(hasKannadaScript(getSessionRes.body.data.messages[1].text)).toBe(true);

    // Follow-up without explicit language field still retains session language 'kn'
    const omittedLangRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'Ninne inda ide, swalpa jaasti agtha ide',
        context: { sessionId: knSessionId },
      },
    });
    expect(omittedLangRes.status).toBe(200);
    expect(omittedLangRes.body.data.sessionId).toBe(knSessionId);
    expect(omittedLangRes.body.data.language).toBe('kn');
    expect(hasKannadaScript(omittedLangRes.body.data.reply)).toBe(true);

    // Sessions list filtered by language=kn includes this session with language='kn'
    const listRes = await invokeApp('GET', '/api/sakhi/sessions?language=kn', {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    expect(listRes.status).toBe(200);
    const found = (listRes.body.data || []).find((s: any) => s.id === knSessionId);
    expect(found).toBeTruthy();
    expect(found.language).toBe('kn');
  });
});
