import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import Tesseract from 'tesseract.js';
import { extractTextFromPdf, isPdf } from './pdf.js';
import { extractClinicalTextWithGemini, generateReportSummary } from './ai.js';
import { queryOne, execute } from '../db/helpers.js';
import { getUploadDir } from '../config/env.js';

function isImageMime(mimeType: string): boolean {
  return (mimeType || '').toLowerCase().startsWith('image/');
}

async function extractTextWithTesseract(filePath: string): Promise<{ text: string; confidence: number }> {
  try {
    const result = await Tesseract.recognize(filePath, 'eng');
    const text = (result?.data?.text || '').trim();
    const confidence = typeof result?.data?.confidence === 'number' ? result.data.confidence : 0;
    return { text, confidence };
  } catch (err) {
    console.warn('[Doc OCR] Tesseract error:', err);
    return { text: '', confidence: 0 };
  }
}

export async function processDocument(documentId: string): Promise<void> {
  try {
    const doc = queryOne('SELECT * FROM documents WHERE id = ?', [documentId]);
    if (!doc) return;

    execute("UPDATE documents SET processing_status = 'processing' WHERE id = ?", [documentId]);

    const uploadDir = getUploadDir();
    const filePath = path.resolve(uploadDir, doc.file_name);

    let extractedText = '';
    let ocrConfidence: 'high' | 'medium' | 'low' = 'high';

    if (fs.existsSync(filePath)) {
      if (isPdf(doc.mime_type)) {
        // 1. Try digital PDF text extraction first
        try {
          extractedText = await extractTextFromPdf(filePath);
        } catch (err) {
          console.warn('[Doc Process] PDF text extraction error:', err);
        }

        // 2. If scanned PDF (very little or no embedded text), run Gemini Vision PDF OCR
        if (!extractedText || extractedText.trim().length < 40) {
          const visionPdf = await extractClinicalTextWithGemini(filePath, 'application/pdf');
          if (visionPdf && visionPdf.text.length > (extractedText?.length || 0)) {
            extractedText = visionPdf.text;
            ocrConfidence = visionPdf.confidence;
          } else if (!extractedText) {
            ocrConfidence = 'low';
          }
        }
      } else if (isImageMime(doc.mime_type)) {
        // Image OCR: Run Gemini Vision OCR & Tesseract local OCR
        const [visionResult, tessResult] = await Promise.all([
          extractClinicalTextWithGemini(filePath, doc.mime_type),
          extractTextWithTesseract(filePath),
        ]);

        if (visionResult && visionResult.text.length >= 20) {
          extractedText = visionResult.text;
          ocrConfidence = visionResult.confidence;
        } else if (tessResult.text.length > 0) {
          extractedText = tessResult.text;
          ocrConfidence = tessResult.confidence >= 70 ? 'high' : tessResult.confidence >= 45 ? 'medium' : 'low';
        } else if (visionResult?.text) {
          extractedText = visionResult.text;
          ocrConfidence = visionResult.confidence;
        } else {
          ocrConfidence = 'low';
        }
      }
    }

    execute(
      "UPDATE documents SET extracted_text = ?, processing_status = 'completed' WHERE id = ?",
      [extractedText, documentId]
    );

    // Update related medical report if attached
    const report = queryOne('SELECT * FROM medical_reports WHERE document_id = ?', [documentId]);
    if (report) {
      execute("UPDATE medical_reports SET processing_status = 'processing' WHERE id = ?", [report.id]);

      const { summary, findings } = await generateReportSummary(extractedText, report.report_name, {
        filePath,
        mimeType: doc.mime_type,
        ocrConfidence,
      });

      execute(
        "UPDATE medical_reports SET extracted_text = ?, ai_summary = ?, findings = ?, processing_status = 'completed' WHERE id = ?",
        [extractedText, summary, findings, report.id]
      );

      // Create real database notification when report analysis completes
      const notifMsg =
        ocrConfidence === 'low' || !extractedText
          ? `Your report "${report.report_name}" was uploaded, but text quality was low. Open Reports to review or upload a clearer scan.`
          : `Analysis for "${report.report_name}" is complete. Click to review extracted values and ask Sakhi AI.`;

      execute(
        `INSERT INTO notifications (id, user_id, type, title, message, related_id)
         VALUES (?, ?, 'report_uploaded', ?, ?, ?)`,
        [uuidv4(), report.patient_id, 'Medical Report Analysis Complete', notifMsg, report.id]
      );
    }
  } catch (error) {
    console.error('[Doc Process] Error processing document:', error);
    execute("UPDATE documents SET processing_status = 'failed' WHERE id = ?", [documentId]);
    const report = queryOne('SELECT * FROM medical_reports WHERE document_id = ?', [documentId]);
    if (report) {
      execute("UPDATE medical_reports SET processing_status = 'failed' WHERE id = ?", [report.id]);
    }
  }
}
