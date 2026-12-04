import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { query, queryOne, execute } from '../db/helpers.js';
import { processDocument } from '../services/documents.js';
import { generateReportSummary } from '../services/ai.js';

const router = Router();

// Upload report
router.post('/upload', authenticateToken, uploadSingle, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, error: 'No report file uploaded' });
      return;
    }

    const { reportName, category, reportDate } = req.body;
    const documentId = uuidv4();
    const reportId = uuidv4();
    const patientId = req.user!.userId;

    // Create document entry
    execute(
      `INSERT INTO documents (id, patient_id, file_name, original_name, category, mime_type, file_size, processing_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        documentId,
        patientId,
        req.file.filename,
        reportName || req.file.originalname,
        category || 'lab_report',
        req.file.mimetype,
        req.file.size
      ]
    );

    // Create report entry
    execute(
      `INSERT INTO medical_reports (id, patient_id, document_id, report_name, category, report_date, processing_status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [
        reportId,
        patientId,
        documentId,
        reportName || req.file.originalname,
        category || 'lab_report',
        reportDate || new Date().toISOString().split('T')[0]
      ]
    );

    // Trigger OCR & AI summary in background
    processDocument(documentId).catch(err => console.error('[Report Processing Error]:', err));

    res.status(201).json({
      success: true,
      data: {
        id: reportId,
        documentId,
        reportName: reportName || req.file.originalname,
        category: category || 'lab_report',
        processingStatus: 'pending'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Report upload failed' });
  }
});

// List reports
router.get('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const patientId = req.user!.userId;
    const reports = query('SELECT * FROM medical_reports WHERE patient_id = ? ORDER BY created_at DESC', [patientId]);

    res.json({
      success: true,
      data: reports.map(r => ({
        id: r.id,
        patientId: r.patient_id,
        documentId: r.document_id,
        reportName: r.report_name,
        category: r.category,
        reportDate: r.report_date,
        uploadDate: r.upload_date,
        extractedText: r.extracted_text,
        aiSummary: r.ai_summary,
        findings: r.findings,
        processingStatus: r.processing_status,
        createdAt: r.created_at,
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch reports' });
  }
});

// Get report details
router.get('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const r = queryOne('SELECT * FROM medical_reports WHERE id = ?', [req.params.id]);
    if (!r) {
      res.status(404).json({ success: false, error: 'Report not found' });
      return;
    }

    if (r.patient_id !== req.user!.userId) {
      const guardianRel = queryOne(
        `SELECT id FROM guardian_relationships
         WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
        [r.patient_id, req.user!.userId]
      );
      const docAppt = req.user!.activeRole === 'doctor'
        ? queryOne('SELECT id FROM appointments WHERE patient_id = ? AND doctor_id = ?', [r.patient_id, req.user!.userId])
        : null;
      if (!guardianRel && !docAppt) {
        res.status(403).json({ success: false, error: 'Access denied' });
        return;
      }
    }

    res.json({
      success: true,
      data: {
        id: r.id,
        patientId: r.patient_id,
        documentId: r.document_id,
        reportName: r.report_name,
        category: r.category,
        reportDate: r.report_date,
        uploadDate: r.upload_date,
        extractedText: r.extracted_text,
        aiSummary: r.ai_summary,
        findings: r.findings,
        processingStatus: r.processing_status,
        createdAt: r.created_at,
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch report' });
  }
});

// Re-generate summary
router.post('/:id/summarize', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const r = queryOne('SELECT * FROM medical_reports WHERE id = ?', [req.params.id]);
    if (!r) {
      res.status(404).json({ success: false, error: 'Report not found' });
      return;
    }

    if (r.patient_id !== req.user!.userId) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    const { summary, findings } = await generateReportSummary(r.extracted_text || '', r.report_name);
    execute('UPDATE medical_reports SET ai_summary = ?, findings = ? WHERE id = ?', [summary, findings, r.id]);

    res.json({
      success: true,
      data: { aiSummary: summary, findings }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to generate summary' });
  }
});

// Delete report
router.delete('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const report = queryOne('SELECT * FROM medical_reports WHERE id = ? AND patient_id = ?', [req.params.id, req.user!.userId]);
    if (!report) {
      res.status(404).json({ success: false, error: 'Report not found or permission denied' });
      return;
    }
    if (report.document_id) {
      execute('DELETE FROM documents WHERE id = ?', [report.document_id]);
    }
    execute('DELETE FROM medical_reports WHERE id = ?', [report.id]);
    res.json({ success: true, message: 'Medical report deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete medical report' });
  }
});

export default router;

