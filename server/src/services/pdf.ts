// ============================================
// MediMate AI - PDF Text Extraction Service
// ============================================

import fs from 'fs';
import pdfParse from 'pdf-parse';

/**
 * Extract text content from a PDF file.
 * @param filePath - Absolute or relative path to the PDF file.
 * @returns The extracted text content.
 */
export async function extractTextFromPdf(filePath: string): Promise<string> {
  try {
    if (!fs.existsSync(filePath)) {
      throw new Error(`PDF file not found: ${filePath}`);
    }

    const dataBuffer = fs.readFileSync(filePath);
    const pdfData = await pdfParse(dataBuffer);

    if (!pdfData.text || pdfData.text.trim().length === 0) {
      return '';
    }

    // Clean up the extracted text
    const cleanedText = pdfData.text
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return cleanedText;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[PDF] Failed to extract text from ${filePath}:`, message);
    throw new Error(`PDF text extraction failed: ${message}`);
  }
}

/**
 * Check if a file is a PDF based on MIME type.
 */
export function isPdf(mimeType: string): boolean {
  return mimeType === 'application/pdf';
}
