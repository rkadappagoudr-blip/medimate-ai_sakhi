import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import { v4 as uuidv4 } from 'uuid';
import Tesseract from 'tesseract.js';
import { extractTextFromPdf, isPdf } from './pdf.js';
import { extractClinicalTextWithGemini, generateReportSummary } from './ai.js';
import { queryOne, execute } from '../db/helpers.js';
import { getUploadDir } from '../config/env.js';

function isImageMime(mimeType: string): boolean {
  return (mimeType || '').toLowerCase().startsWith('image/');
}

function isDocxMime(mimeType: string, filePath: string): boolean {
  const m = (mimeType || '').toLowerCase();
  return (
    m === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    filePath.toLowerCase().endsWith('.docx')
  );
}

function isDocOrTextMime(mimeType: string, filePath: string): boolean {
  const m = (mimeType || '').toLowerCase();
  return (
    m === 'application/msword' ||
    m === 'text/plain' ||
    filePath.toLowerCase().endsWith('.doc') ||
    filePath.toLowerCase().endsWith('.txt')
  );
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

function extractTextFromDocxBuffer(buf: Buffer): string {
  // Locate End of Central Directory signature 0x06054b50
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return '';

  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;

  const sections: string[] = [];
  for (let idx = 0; idx < totalEntries && pos + 46 <= buf.length; idx++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const compressionMethod = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const fileNameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const entryName = buf.toString('utf8', pos + 46, pos + 46 + fileNameLen);
    pos += 46 + fileNameLen + extraLen + commentLen;

    const isRelevantXml =
      entryName === 'word/document.xml' ||
      /^word\/(header|footer)\d*\.xml$/i.test(entryName);

    if (isRelevantXml) {
      if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
      const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
      const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      if (dataStart + compressedSize > buf.length) continue;
      const slice = buf.subarray(dataStart, dataStart + compressedSize);

      let xmlBytes: Buffer;
      if (compressionMethod === 0) {
        xmlBytes = slice;
      } else if (compressionMethod === 8) {
        xmlBytes = zlib.inflateRawSync(slice);
      } else {
        continue;
      }

      const xml = xmlBytes.toString('utf8');
      const text = decodeXmlEntities(
        xml
          .replace(/<\/w:p>/g, '\n')
          .replace(/<\/w:tr>/g, '\n')
          .replace(/<\/w:tc>/g, ' | ')
          .replace(/<[^>]+>/g, '')
      )
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (text) sections.push(text);
    }
  }
  return sections.join('\n\n').trim();
}

function extractTextFromLegacyDocOrTxt(filePath: string, mimeType: string): string {
  const buf = fs.readFileSync(filePath);
  if (mimeType === 'text/plain' || filePath.toLowerCase().endsWith('.txt')) {
    return buf.toString('utf8').trim();
  }
  // Legacy binary .doc: extract readable ASCII/Unicode text runs cleanly
  const raw = buf.toString('latin1');
  const runs = raw.match(/[\x20-\x7E\r\n\t]{5,}/g) || [];
  return runs
    .filter(r => /[a-zA-Z]{2,}/.test(r) && !/^Microsoft|Normal\.dotm|Root Entry|WordDocument/i.test(r.trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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

export async function extractDocumentTextAndConfidence(
  filePath: string,
  mimeType: string
): Promise<{ extractedText: string; ocrConfidence: 'high' | 'medium' | 'low' }> {
  let extractedText = '';
  let ocrConfidence: 'high' | 'medium' | 'low' = 'high';

  if (!fs.existsSync(filePath)) {
    return { extractedText: '', ocrConfidence: 'low' };
  }

  if (isPdf(mimeType)) {
    try {
      extractedText = await extractTextFromPdf(filePath);
    } catch (err) {
      console.warn('[Doc Process] PDF text extraction error:', err);
    }

    const ocrEnabled = process.env.ENABLE_OCR !== 'false';
    if (ocrEnabled && (!extractedText || extractedText.trim().length < 40)) {
      const visionPdf = await extractClinicalTextWithGemini(filePath, 'application/pdf');
      if (visionPdf && visionPdf.text.length > (extractedText?.length || 0)) {
        extractedText = visionPdf.text;
        ocrConfidence = visionPdf.confidence;
      } else if (!extractedText) {
        ocrConfidence = 'low';
      }
    }
  } else if (isImageMime(mimeType)) {
    const ocrEnabled = process.env.ENABLE_OCR !== 'false';
    if (!ocrEnabled) {
      return { extractedText: '', ocrConfidence: 'low' };
    }
    // Optimization: run Gemini Vision OCR first; fall back to local Tesseract WASM only when Vision is unavailable or low-confidence
    const visionResult = await extractClinicalTextWithGemini(filePath, mimeType);
    if (visionResult && visionResult.text.length >= 20 && visionResult.confidence !== 'low') {
      extractedText = visionResult.text;
      ocrConfidence = visionResult.confidence;
    } else {
      const tessResult = await extractTextWithTesseract(filePath);
      if (visionResult && visionResult.text.length >= tessResult.text.length && visionResult.text.length > 0) {
        extractedText = visionResult.text;
        ocrConfidence = visionResult.confidence;
      } else if (tessResult.text.length > 0) {
        extractedText = tessResult.text;
        ocrConfidence = tessResult.confidence >= 70 ? 'high' : tessResult.confidence >= 45 ? 'medium' : 'low';
      } else {
        ocrConfidence = 'low';
      }
    }
  } else if (isDocxMime(mimeType, filePath)) {
    try {
      const buf = fs.readFileSync(filePath);
      extractedText = extractTextFromDocxBuffer(buf);
      if (!extractedText) ocrConfidence = 'low';
    } catch (err) {
      console.warn('[Doc Process] DOCX extraction error:', err);
      ocrConfidence = 'low';
    }
  } else if (isDocOrTextMime(mimeType, filePath)) {
    try {
      extractedText = extractTextFromLegacyDocOrTxt(filePath, mimeType);
      if (!extractedText) ocrConfidence = 'low';
    } catch (err) {
      console.warn('[Doc Process] DOC/TXT extraction error:', err);
      ocrConfidence = 'low';
    }
  }

  return { extractedText, ocrConfidence };
}

export async function processDocument(documentId: string): Promise<void> {
  try {
    const doc = queryOne('SELECT * FROM documents WHERE id = ?', [documentId]);
    if (!doc) return;

    execute("UPDATE documents SET processing_status = 'processing' WHERE id = ?", [documentId]);

    const uploadDir = getUploadDir();
    const filePath = path.resolve(uploadDir, doc.file_name);

    const { extractedText, ocrConfidence } = await extractDocumentTextAndConfidence(filePath, doc.mime_type);

    execute(
      "UPDATE documents SET extracted_text = ?, processing_status = 'completed' WHERE id = ?",
      [extractedText, documentId]
    );

    // Update related medical report if attached
    const report = queryOne('SELECT * FROM medical_reports WHERE document_id = ?', [documentId]);
    if (report) {
      execute("UPDATE medical_reports SET processing_status = 'processing' WHERE id = ?", [report.id]);

      const { summaryEn, summaryKn, findings } = await generateReportSummary(extractedText, report.report_name, {
        filePath,
        mimeType: doc.mime_type,
        ocrConfidence,
      });

      execute(
        "UPDATE medical_reports SET extracted_text = ?, ai_summary = ?, ai_summary_kn = ?, findings = ?, processing_status = 'completed' WHERE id = ?",
        [extractedText, summaryEn, summaryKn, findings, report.id]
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
