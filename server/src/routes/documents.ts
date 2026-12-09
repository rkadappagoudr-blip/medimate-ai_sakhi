import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { authenticateToken, authenticateTokenOrQuery } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { query, queryOne, execute } from '../db/helpers.js';
import { processDocument } from '../services/documents.js';
import { getUploadDir } from '../config/env.js';

const router = Router();

// Upload document
router.post('/upload', authenticateToken, uploadSingle, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, error: 'No file uploaded' });
      return;
    }

    const { category, customName } = req.body;
    const documentId = uuidv4();
    const patientId = req.user!.userId;

    execute(
      `INSERT INTO documents (id, patient_id, file_name, original_name, category, mime_type, file_size, processing_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        documentId,
        patientId,
        req.file.filename,
        customName || req.file.originalname,
        category || 'other',
        req.file.mimetype,
        req.file.size
      ]
    );

    // Asynchronously trigger extraction
    processDocument(documentId).catch(err => console.error('[Doc Processing Error]:', err));

    res.status(201).json({
      success: true,
      data: {
        id: documentId,
        fileName: req.file.filename,
        originalName: customName || req.file.originalname,
        category: category || 'other',
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
        processingStatus: 'pending'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'File upload failed' });
  }
});

// List documents
router.get('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const patientId = req.user!.userId;
    const { category, search } = req.query;

    let sql = 'SELECT * FROM documents WHERE patient_id = ?';
    const params: any[] = [patientId];

    if (category && typeof category === 'string' && category !== 'all') {
      sql += ' AND category = ?';
      params.push(category);
    }

    if (search && typeof search === 'string') {
      sql += ' AND original_name LIKE ?';
      params.push(`%${search}%`);
    }

    sql += ' ORDER BY created_at DESC';

    const docs = query(sql, params).map(doc => ({
      id: doc.id,
      patientId: doc.patient_id,
      fileName: doc.file_name,
      originalName: doc.original_name,
      category: doc.category,
      mimeType: doc.mime_type,
      fileSize: doc.file_size,
      processingStatus: doc.processing_status,
      extractedText: doc.extracted_text,
      createdAt: doc.created_at,
    }));

    res.json({ success: true, data: docs });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to retrieve documents' });
  }
});

// Get document details
router.get('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const doc = queryOne('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Document not found' });
      return;
    }

    // Check ownership or relationship
    if (doc.patient_id !== req.user!.userId) {
      const rel = queryOne(
        `SELECT * FROM guardian_relationships 
         WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
        [doc.patient_id, req.user!.userId]
      );
      if (!rel) {
        res.status(403).json({ success: false, error: 'Access denied' });
        return;
      }
    }

    res.json({
      success: true,
      data: {
        id: doc.id,
        patientId: doc.patient_id,
        fileName: doc.file_name,
        originalName: doc.original_name,
        category: doc.category,
        mimeType: doc.mime_type,
        fileSize: doc.file_size,
        processingStatus: doc.processing_status,
        extractedText: doc.extracted_text,
        createdAt: doc.created_at,
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch document' });
  }
});

function canAccessDocument(requestUserId: string, activeRole: string, ownerId: string): boolean {
  if (ownerId === requestUserId) return true;
  if (activeRole === 'doctor') {
    const appt = queryOne(
      'SELECT id FROM appointments WHERE patient_id = ? AND doctor_id = ?',
      [ownerId, requestUserId]
    );
    if (appt) return true;
  }
  const rel = queryOne(
    `SELECT id FROM guardian_relationships
     WHERE patient_user_id = ? AND guardian_user_id = ? AND status = 'accepted'`,
    [ownerId, requestUserId]
  );
  return Boolean(rel);
}

// View document inline (Images / PDFs / Reports) — authenticated & access-checked
router.get('/:id/view', authenticateTokenOrQuery, (req: Request, res: Response): void => {
  try {
    const doc = queryOne('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Document not found' });
      return;
    }
    if (!canAccessDocument(req.user!.userId, req.user!.activeRole, doc.patient_id)) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    const uploadDir = getUploadDir();
    const filePath = path.resolve(uploadDir, path.basename(doc.file_name));

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ success: false, error: 'File content missing on storage' });
      return;
    }

    if (doc.mime_type) {
      res.setHeader('Content-Type', doc.mime_type);
    }
    const safeName = String(doc.original_name || 'document').replace(/[\r\n"]/g, '_');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.sendFile(filePath);
  } catch (error) {
    res.status(500).json({ success: false, error: 'View document failed' });
  }
});

// Download document — authenticated & access-checked
router.get('/:id/download', authenticateTokenOrQuery, (req: Request, res: Response): void => {
  try {
    const doc = queryOne('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Document not found' });
      return;
    }
    if (!canAccessDocument(req.user!.userId, req.user!.activeRole, doc.patient_id)) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    const uploadDir = getUploadDir();
    const filePath = path.resolve(uploadDir, path.basename(doc.file_name));

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ success: false, error: 'File content missing on storage' });
      return;
    }

    const safeName = String(doc.original_name || 'document').replace(/[\r\n"]/g, '_');
    res.download(filePath, safeName);
  } catch (error) {
    res.status(500).json({ success: false, error: 'Download failed' });
  }
});

// Delete document
router.delete('/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const doc = queryOne('SELECT * FROM documents WHERE id = ? AND patient_id = ?', [req.params.id, req.user!.userId]);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Document not found or permission denied' });
      return;
    }

    const uploadDir = getUploadDir();
    const filePath = path.resolve(uploadDir, doc.file_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    execute('DELETE FROM documents WHERE id = ?', [doc.id]);
    execute('DELETE FROM medical_reports WHERE document_id = ?', [doc.id]);

    res.json({ success: true, message: 'Document deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Deletion failed' });
  }
});

export default router;

