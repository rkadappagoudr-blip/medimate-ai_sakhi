import { Router, Request, Response } from 'express';
import path from 'path';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken, authenticateOptional } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import {
  handleSakhiAgent,
  explainReport,
  generateReportSummary,
  getGeminiApiKey,
  SakhiReportContext,
} from '../services/ai.js';
import { getModelManagerStatus } from '../services/geminiModelManager.js';
import { extractDocumentTextAndConfidence } from '../services/documents.js';
import {
  loadOrCreateSakhiSession,
  listSakhiSessions,
  deleteSakhiSession,
  persistSakhiTurn,
  resetSakhiSession,
  getUserMemories,
  saveUserMemoryWithConsent,
  deleteUserMemory,
  getAuditLogsForUser,
} from '../services/agent/auditAndMemoryService.js';
import { transcribeAudioWithGemini } from '../services/speech.js';
import { queryOne, execute } from '../db/helpers.js';
import { getUploadDir } from '../config/env.js';

const router = Router();
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// High-accuracy audio transcription verification endpoint
router.post('/transcribe', authenticateOptional, audioUpload.single('audio'), async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ success: false, error: 'Audio recording is required' });
      return;
    }

    const lang = req.body?.language === 'kn' ? 'kn' : 'en';
    const result = await transcribeAudioWithGemini(req.file.buffer, req.file.mimetype, lang);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('[Sakhi Transcribe Error]:', error);
    res.status(500).json({ success: false, error: 'Audio transcription failed' });
  }
});

function canAccessPatientRecord(requestUserId: string, requestRole: string, targetPatientId: string): boolean {
  if (requestUserId === targetPatientId) return true;
  if (requestRole === 'doctor') {
    const appt = queryOne(
      'SELECT id FROM appointments WHERE patient_id = ? AND doctor_id = ?',
      [targetPatientId, requestUserId]
    );
    if (appt) return true;
  }
  const guardianRel = queryOne(
    `SELECT id FROM guardian_relationships
     WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
    [targetPatientId, requestUserId]
  );
  return Boolean(guardianRel);
}

// Chat with Sakhi AI (Accessible with or without active login session; authenticated unlocks report lookup)
router.post('/chat', authenticateOptional, async (req: Request, res: Response): Promise<void> => {
  try {
    const { message, language, context } = req.body;
    if (!message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ success: false, error: 'Message is required' });
      return;
    }

    const user = req.user?.userId
      ? queryOne('SELECT full_name FROM users WHERE id = ?', [req.user.userId])
      : null;

    // Resolve authoritative Medical Report or Document context from database
    let reportContext: SakhiReportContext | undefined;
    const requestedReportId = context?.report?.reportId || context?.reportId;
    const requestedDocumentId = context?.report?.documentId || context?.documentId;
    if (requestedReportId) {
      if (!req.user?.userId) {
        res.status(401).json({ success: false, error: 'Authentication required to inspect medical reports' });
        return;
      }
      const report = queryOne('SELECT * FROM medical_reports WHERE id = ?', [requestedReportId]);
      if (!report) {
        res.status(404).json({ success: false, error: 'Selected medical report not found' });
        return;
      }
      if (!canAccessPatientRecord(req.user.userId, req.user.activeRole, report.patient_id)) {
        res.status(403).json({ success: false, error: 'Access denied to this medical report' });
        return;
      }

      const linkedDoc = report.document_id
        ? queryOne('SELECT * FROM documents WHERE id = ?', [report.document_id])
        : null;
      const uploadDir = getUploadDir();
      const inlineFilePath = linkedDoc?.file_name ? path.resolve(uploadDir, path.basename(linkedDoc.file_name)) : undefined;

      reportContext = {
        reportId: report.id,
        reportName: report.report_name,
        category: report.category,
        reportDate: report.report_date,
        extractedText: report.extracted_text || linkedDoc?.extracted_text || '',
        aiSummary: report.ai_summary || '',
        findings: report.findings || '',
        inlineFilePath,
        inlineMimeType: linkedDoc?.mime_type,
      };
    } else if (requestedDocumentId) {
      if (!req.user?.userId) {
        res.status(401).json({ success: false, error: 'Authentication required to inspect medical documents' });
        return;
      }
      const doc = queryOne('SELECT * FROM documents WHERE id = ?', [requestedDocumentId]);
      if (!doc) {
        res.status(404).json({ success: false, error: 'Selected document not found' });
        return;
      }
      if (!canAccessPatientRecord(req.user.userId, req.user.activeRole, doc.patient_id)) {
        res.status(403).json({ success: false, error: 'Access denied to this medical document' });
        return;
      }
      const uploadDir = getUploadDir();
      const inlineFilePath = doc.file_name ? path.resolve(uploadDir, path.basename(doc.file_name)) : undefined;
      reportContext = {
        reportId: doc.id,
        reportName: doc.original_name,
        category: doc.category,
        reportDate: doc.created_at,
        extractedText: doc.extracted_text || '',
        inlineFilePath,
        inlineMimeType: doc.mime_type,
      };
    } else if (context?.report) {
      reportContext = context.report;
    }

    // Emergency keyword notice
    const urgentKeywords = [
      'chest pain',
      'heart attack',
      'cannot breathe',
      'difficulty breathing',
      'severe bleeding',
      'stroke',
      'unconscious',
    ];
    const hasEmergency = urgentKeywords.some(kw => message.toLowerCase().includes(kw));

    // Hydrate persisted session context strictly partitioned by active chat language (en vs kn)
    const chatLanguage: 'en' | 'kn' = language === 'kn' ? 'kn' : 'en';
    const persistedSession = req.user?.userId
      ? loadOrCreateSakhiSession(req.user.userId, context?.sessionId, chatLanguage, true)
      : null;

    let agentResult = await handleSakhiAgent(message, {
      userId: req.user?.userId,
      activeRole: req.user?.activeRole,
      patientName: user?.full_name,
      language: language || 'en',
      page: context?.page,
      history:
        Array.isArray(context?.history) && context.history.length > 0
          ? context.history
          : persistedSession?.messages.slice(-8).map(m => ({ sender: m.sender, text: m.text })),
      report: reportContext,
      consultation: context?.consultation,
      deviceContacts: Array.isArray(context?.deviceContacts) ? context.deviceContacts : undefined,
      sessionMemory: { ...(persistedSession?.sessionMemory || {}), ...(context?.sessionMemory || {}) },
      discoveryState:
        context?.discoveryState ||
        context?.sessionMemory?.discoveryState ||
        persistedSession?.sessionMemory?.discoveryState,
      taskState:
        context?.taskState ||
        context?.sessionMemory?.taskState ||
        persistedSession?.taskState,
      discoveryLocation: context?.discoveryLocation,
    });

    if (hasEmergency) {
      const updatedReply = agentResult.reply.includes('112')
        ? agentResult.reply
        : `⚠️ **EMERGENCY NOTICE**: If you or someone with you is experiencing severe symptoms like chest pain, severe breathing difficulty, or unconsciousness, please call **112** (Emergency in India) or visit the nearest emergency room immediately!\n\n` +
          agentResult.reply;
      const hasEmergencyCallAction = agentResult.actions.some(
        a => a.type === 'confirm_call' && a.payload?.isEmergency
      );
      const updatedActions = hasEmergencyCallAction
        ? agentResult.actions
        : [
            ...agentResult.actions,
            {
              type: 'confirm_call' as const,
              requiresConfirmation: true,
              label: 'Call Emergency Services (112)',
              payload: {
                name: 'India Emergency Services (112)',
                phone: '112',
                relation: 'National Emergency Helpline',
                isEmergency: true,
              },
            },
          ];
      agentResult = {
        ...agentResult,
        reply: updatedReply,
        actions: updatedActions,
        memoryPatch: {
          ...agentResult.memoryPatch,
          discoveryState: {
            ...(agentResult.memoryPatch?.discoveryState || {}),
            stage: 'emergency',
            emergencyDetected: true,
          },
        },
      };
    }

    // Persist turn & updated session state for authenticated users
    if (req.user?.userId && persistedSession) {
      const updatedSessionMemory = {
        ...(persistedSession.sessionMemory || {}),
        ...(context?.sessionMemory || {}),
        ...(agentResult.memoryPatch || {}),
      };
      persistSakhiTurn({
        sessionId: persistedSession.id,
        userId: req.user.userId,
        userMessage: message.trim(),
        sakhiReply: agentResult.reply,
        language: chatLanguage,
        taskState: agentResult.taskState || agentResult.memoryPatch?.taskState || persistedSession.taskState,
        sessionMemory: updatedSessionMemory,
        taskPlan: agentResult.taskPlan,
        toolsUsed: agentResult.toolsUsed,
      });
    }

    res.json({
      success: true,
      data: {
        sessionId: persistedSession?.id,
        reply: agentResult.reply,
        actions: agentResult.actions,
        memoryPatch: agentResult.memoryPatch,
        discoveryState: agentResult.memoryPatch?.discoveryState,
        taskState: agentResult.taskState || agentResult.memoryPatch?.taskState,
        taskPlan: agentResult.taskPlan,
        toolsUsed: agentResult.toolsUsed,
        domainCategory: agentResult.domainCategory,
        domainReason: agentResult.domainReason,
        verifiedTranscript: message.trim(),
      },
    });
  } catch (error) {
    console.error('[Sakhi Chat Error]:', error);
    res.status(500).json({ success: false, error: 'Sakhi assistant encountered an error' });
  }
});

// Explain report
router.post('/explain-report/:reportId', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const report = queryOne('SELECT * FROM medical_reports WHERE id = ?', [req.params.reportId]);
    if (!report) {
      res.status(404).json({ success: false, error: 'Report not found' });
      return;
    }

    if (!canAccessPatientRecord(req.user!.userId, req.user!.activeRole, report.patient_id)) {
      res.status(403).json({ success: false, error: 'Access denied to this medical report' });
      return;
    }

    const linkedDoc = report.document_id
      ? queryOne('SELECT * FROM documents WHERE id = ?', [report.document_id])
      : null;
    const uploadDir = getUploadDir();
    const filePath = linkedDoc?.file_name ? path.resolve(uploadDir, linkedDoc.file_name) : undefined;

    const textToExplain = report.extracted_text || linkedDoc?.extracted_text || '';
    const explanation = await explainReport(textToExplain, report.report_name, {
      filePath,
      mimeType: linkedDoc?.mime_type,
    });

    res.json({
      success: true,
      data: {
        explanation,
        reportName: report.report_name,
        extractedText: textToExplain,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to explain report' });
  }
});

// Get Sakhi AI Service Status
router.get('/status', async (_req: Request, res: Response): Promise<void> => {
  const hasGeminiKey = Boolean(getGeminiApiKey());
  const managerStatus = await getModelManagerStatus('chat');
  const model = managerStatus.activeModel;
  res.json({
    success: true,
    data: {
      agentName: 'MediMate Sakhi AI',
      activeEngine: hasGeminiKey ? `Gemini Cloud Active (${model})` : 'MediMate Clinical AI Agent (Native Active)',
      version: '2.6.0',
      model: hasGeminiKey ? model : 'clinical-native-v2',
      modelManager: managerStatus,
      voiceIdentity: 'Natural Female Companion (English & Kannada)',
      wakeWordPhrase: 'Hey Sakhi',
      capabilities: [
        'Warm & Empathetic Female Companion Persona',
        'Multi-Turn Context Continuity',
        'Natural Female Speech Synthesis (TTS) & Speed Controls',
        'In-App & Android Foreground Wake-Word ("Hey Sakhi")',
        'Multilingual Clinical Guidance (English & Kannada)',
        'Symptom & Vitals Assessment (Hypertension, Diabetes, Fevers)',
        'Emergency 112 Red Flag Interception',
        'PDF & Image OCR + Laboratory Report Explanation',
        'Consultation Triage & Specialist Guidance',
        'Medication Adherence & Scheduling Support',
      ],
      hasCustomKey: hasGeminiKey,
    },
  });
});

// Upload image, PDF, DOC, DOCX, or TXT directly in Sakhi chat for OCR + AI analysis
router.post('/upload', authenticateToken, uploadSingle, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, error: 'Please select an image, PDF, or document file to upload.' });
      return;
    }

    const userId = req.user!.userId;
    const lang: 'en' | 'kn' = req.body?.language === 'kn' ? 'kn' : 'en';
    const customPrompt = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const requestedSessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : undefined;

    const documentId = uuidv4();
    const reportId = uuidv4();
    const originalName = req.file.originalname || req.file.filename;
    const uploadDir = getUploadDir();
    const filePath = path.resolve(uploadDir, req.file.filename);

    execute(
      `INSERT INTO documents (id, patient_id, file_name, original_name, category, mime_type, file_size, processing_status)
       VALUES (?, ?, ?, ?, 'lab_report', ?, ?, 'processing')`,
      [documentId, userId, req.file.filename, originalName, req.file.mimetype, req.file.size]
    );

    const { extractedText, ocrConfidence } = await extractDocumentTextAndConfidence(filePath, req.file.mimetype);

    execute(
      `UPDATE documents SET extracted_text = ?, processing_status = 'completed' WHERE id = ?`,
      [extractedText, documentId]
    );

    const { summary, findings } = await generateReportSummary(extractedText, originalName, {
      filePath,
      mimeType: req.file.mimetype,
      ocrConfidence,
      language: lang,
    });

    execute(
      `INSERT INTO medical_reports (
         id, patient_id, document_id, report_name, category, report_date,
         extracted_text, ai_summary, findings, processing_status
       ) VALUES (?, ?, ?, ?, 'lab_report', date('now'), ?, ?, ?, 'completed')`,
      [reportId, userId, documentId, originalName, extractedText, summary, findings]
    );

    const reportContext: SakhiReportContext = {
      reportId,
      reportName: originalName,
      category: 'lab_report',
      reportDate: new Date().toISOString().split('T')[0],
      extractedText,
      aiSummary: summary,
      findings,
      inlineFilePath: filePath,
      inlineMimeType: req.file.mimetype,
    };

    const user = queryOne('SELECT full_name FROM users WHERE id = ?', [userId]);
    const persistedSession = loadOrCreateSakhiSession(userId, requestedSessionId, lang, true);

    const userDisplayMessage = customPrompt
      ? `${customPrompt} (Attached: ${originalName})`
      : lang === 'kn'
      ? `ದಯವಿಟ್ಟು ಈ ಫೈಲ್ ಅನ್ನು ವಿಶ್ಲೇಷಿಸಿ: ${originalName}`
      : `Please analyze and explain this uploaded file: ${originalName}`;

    let replyText = '';
    let actions: any[] = [
      {
        type: 'set_report_context',
        label: originalName,
        payload: {
          reportId,
          reportName: originalName,
          category: 'lab_report',
          reportDate: reportContext.reportDate,
          extractedText,
          aiSummary: summary,
          findings,
        },
      },
    ];
    let toolsUsed: string[] = ['sakhi_document_upload'];
    let memoryPatch: Record<string, any> = {
      lastReferencedReport: {
        reportId,
        reportName: originalName,
        reportDate: reportContext.reportDate,
      },
    };

    if (customPrompt) {
      const agentResult = await handleSakhiAgent(customPrompt, {
        userId,
        activeRole: req.user!.activeRole,
        patientName: user?.full_name,
        language: lang,
        history: persistedSession.messages.slice(-8).map(m => ({ sender: m.sender, text: m.text })),
        report: reportContext,
        sessionMemory: { ...(persistedSession.sessionMemory || {}), ...memoryPatch },
      });
      replyText = agentResult.reply;
      actions = [...actions, ...agentResult.actions];
      toolsUsed = [...toolsUsed, ...(agentResult.toolsUsed || [])];
      memoryPatch = { ...memoryPatch, ...(agentResult.memoryPatch || {}) };
    } else {
      replyText =
        lang === 'kn'
          ? `📄 **ಅಪ್‌ಲೋಡ್ ವಿಶ್ಲೇಷಣೆ: ${originalName}**\n\n**ಸರಳ ವಿವರಣೆ:**\n${summary}\n\n**ಪ್ರಮುಖ ಅಂಶಗಳು:**\n${findings}\n\n*ಈ ಫೈಲ್ ಬಗ್ಗೆ ನೀವು ಕನ್ನಡ ಅಥವಾ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಇನ್ನಷ್ಟು ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಬಹುದು.*`
          : `📄 **Analysis of ${originalName}**\n\n**Summary:**\n${summary}\n\n**Key Extracted Findings:**\n${findings}\n\n*You can ask follow-up questions about this file anytime.*`;
    }

    const attachmentMeta = {
      documentId,
      reportId,
      fileName: originalName,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
    };

    const updatedSessionMemory = {
      ...(persistedSession.sessionMemory || {}),
      ...memoryPatch,
    };

    persistSakhiTurn({
      sessionId: persistedSession.id,
      userId,
      userMessage: userDisplayMessage,
      sakhiReply: replyText,
      language: lang,
      taskState: persistedSession.taskState,
      sessionMemory: updatedSessionMemory,
      toolsUsed,
      attachment: attachmentMeta,
    });

    res.status(201).json({
      success: true,
      data: {
        sessionId: persistedSession.id,
        userMessage: userDisplayMessage,
        reply: replyText,
        attachment: attachmentMeta,
        reportContext: {
          reportId,
          reportName: originalName,
          category: 'lab_report',
          reportDate: reportContext.reportDate,
          extractedText,
          aiSummary: summary,
          findings,
        },
        actions,
        memoryPatch,
        toolsUsed,
      },
    });
  } catch (error: any) {
    console.error('[Sakhi Upload Error]:', error);
    res.status(500).json({ success: false, error: error?.message || 'Failed to upload and analyze file' });
  }
});

// List previous Sakhi conversation sessions for the user (optionally filtered by language)
router.get('/sessions', authenticateToken, (req: Request, res: Response): void => {
  try {
    const rawLang = String(req.query.language || '');
    const langFilter: 'en' | 'kn' | undefined = rawLang === 'kn' ? 'kn' : rawLang === 'en' ? 'en' : undefined;
    const sessions = listSakhiSessions(req.user!.userId, langFilter);
    res.json({ success: true, data: sessions });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to list previous conversations' });
  }
});

// Delete a previous Sakhi conversation session
router.delete('/sessions/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const ok = deleteSakhiSession(req.user!.userId, req.params.id);
    if (!ok) {
      res.status(404).json({ success: false, error: 'Conversation not found' });
      return;
    }
    res.json({ success: true });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to delete conversation' });
  }
});

// Load persisted conversation session, task state & user memory (authenticated)
router.get('/session', authenticateToken, (req: Request, res: Response): void => {
  try {
    const requestedSessionId = String(req.query.sessionId || '') || undefined;
    const hasLangQuery = req.query.language === 'kn' || req.query.language === 'en';
    const lang: 'en' | 'kn' = req.query.language === 'kn' ? 'kn' : 'en';
    const enforceLang = hasLangQuery || !requestedSessionId;
    const session = loadOrCreateSakhiSession(req.user!.userId, requestedSessionId, lang, enforceLang);
    const memories = getUserMemories(req.user!.userId);
    res.json({ success: true, data: { ...session, memories } });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to load Sakhi session' });
  }
});

// Start a fresh persisted session for the active language sheet
router.post('/session/reset', authenticateToken, (req: Request, res: Response): void => {
  try {
    const lang: 'en' | 'kn' = req.body?.language === 'kn' ? 'kn' : 'en';
    const session = resetSakhiSession(req.user!.userId, lang);
    res.json({ success: true, data: session });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to reset Sakhi session' });
  }
});

// Manage consent-based user memory
router.get('/memory', authenticateToken, (req: Request, res: Response): void => {
  res.json({ success: true, data: getUserMemories(req.user!.userId) });
});

router.post('/memory', authenticateToken, (req: Request, res: Response): void => {
  const { key, value, consentGranted } = req.body || {};
  const result = saveUserMemoryWithConsent(req.user!.userId, String(key || ''), String(value || ''), Boolean(consentGranted));
  if (!result.ok) {
    res.status(400).json({ success: false, error: result.error });
    return;
  }
  res.status(201).json({ success: true, data: getUserMemories(req.user!.userId) });
});

router.delete('/memory/:key', authenticateToken, (req: Request, res: Response): void => {
  const ok = deleteUserMemory(req.user!.userId, req.params.key);
  res.json({ success: ok });
});

// Retrieve agent action audit logs for user verification
router.get('/audit-logs', authenticateToken, (req: Request, res: Response): void => {
  res.json({ success: true, data: getAuditLogsForUser(req.user!.userId, 25) });
});

export default router;
