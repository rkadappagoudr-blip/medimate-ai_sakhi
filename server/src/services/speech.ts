// ============================================
// MediMate AI - Verbatim Clinical Speech Transcription Service
// Uses Gemini Multimodal Audio to verify & transcribe spoken user audio
// ============================================

import {
  executeGeminiWithFallback,
  getGeminiRuntimeConfig,
  shouldUseThinkingConfig,
} from './geminiModelManager.js';

export interface TranscriptionVerificationResult {
  transcript: string;
  confidence: number; // 0.0 to 1.0
  unclear: boolean;
  reason?: string;
  provider: 'gemini_audio' | 'unavailable';
}

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Transcribe captured user audio verbatim using Gemini Multimodal Audio.
 * Strictly preserves negations, tenses, time references, and medical terms.
 * Never fabricates or guesses unclear speech.
 */
export async function transcribeAudioWithGemini(
  audioBuffer: Buffer,
  mimeType: string,
  language: 'en' | 'kn' = 'en'
): Promise<TranscriptionVerificationResult> {
  const cfg = getGeminiRuntimeConfig();
  if (!cfg.apiKey) {
    return {
      transcript: '',
      confidence: 0,
      unclear: true,
      reason: 'Gemini API key unavailable for audio transcription',
      provider: 'unavailable',
    };
  }

  if (!audioBuffer || audioBuffer.byteLength < 1200) {
    return {
      transcript: '',
      confidence: 0,
      unclear: true,
      reason: 'Audio recording was empty or too short',
      provider: 'gemini_audio',
    };
  }

  const normalizedMime = (mimeType || 'audio/webm').split(';')[0].trim();
  const base64Audio = audioBuffer.toString('base64');

  const prompt = `You are a strict verbatim medical Speech-to-Text transcriber.
Primary language hint: ${language === 'kn' ? 'Kannada (or English-Kannada)' : 'English (including Indian English accents)'}.

TASK:
Transcribe the spoken audio WORD-FOR-WORD as accurately as possible.

CRITICAL PRESERVATION RULES:
1. Preserve EXACT negations ("not", "don't", "didn't", "haven't", "no", "never"). Never drop "not" or flip positive/negative meaning.
2. Preserve EXACT tense ("had", "have", "am feeling", "was feeling") and time markers ("today", "yesterday", "tomorrow", "since morning").
3. Preserve exact medical words & symptoms ("nauseous", "dizzy", "headache", "fever", medication names) without replacing them with similar-sounding non-medical words.
4. Preserve sentence punctuation cleanly.
5. NEVER invent, autocomplete, or guess words if the audio is silent, mostly background noise, or unintelligible.
6. If the audio is silent, unintelligible, or cut off so the meaning cannot be reliably heard, set "unclear": true and "confidence" below 0.55.

Respond ONLY with valid JSON (no markdown fences):
{
  "transcript": "<exact verbatim spoken text, or empty string if unclear>",
  "confidence": <number between 0.0 and 1.0>,
  "unclear": <boolean>,
  "reason": "<brief reason if unclear, otherwise null>"
}`;

  const execution = await executeGeminiWithFallback<TranscriptionVerificationResult>(
    'audio_transcription',
    async model => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), cfg.audioTimeoutMs);
      try {
        const generationConfig: Record<string, any> = {
          temperature: 0.0,
          maxOutputTokens: 256,
          responseMimeType: 'application/json',
        };
        if (shouldUseThinkingConfig(model)) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }

        const url = `${GEMINI_BASE_URL}/${model}:generateContent?key=${cfg.apiKey}`;
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType: normalizedMime, data: base64Audio } },
                ],
              },
            ],
            generationConfig,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const raw = await response.text();
        if (!raw) {
          return { ok: false, httpStatus: response.status, errorMessage: 'Empty response', retryable: true };
        }

        const parsedResp = JSON.parse(raw);
        if (!response.ok || parsedResp?.error) {
          const errMsg = parsedResp?.error?.message || `HTTP ${response.status}`;
          const isCap = response.status === 400 && /mime|audio|json|thinking|unsupported/i.test(errMsg);
          return {
            ok: false,
            httpStatus: response.status,
            errorMessage: errMsg,
            unsupportedModel: response.status === 404 || isCap,
            retryable: response.status === 429 || response.status >= 500 || isCap,
          };
        }

        const rawText = parsedResp?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p.text || '')
          .join('')
          .trim();

        if (rawText) {
          const jsonMatch = rawText.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const result = JSON.parse(jsonMatch[0]);
            const transcript = String(result.transcript || '').trim();
            const confidence = Math.max(0, Math.min(1, Number(result.confidence ?? (transcript ? 0.9 : 0))));
            const unclear = Boolean(result.unclear) || !transcript || confidence < 0.65;
            return {
              ok: true,
              httpStatus: response.status,
              data: {
                transcript,
                confidence,
                unclear,
                reason: result.reason ? String(result.reason) : undefined,
                provider: 'gemini_audio',
              },
            };
          }
        }

        return { ok: false, httpStatus: response.status, errorMessage: 'Unparseable transcript JSON', retryable: true };
      } catch (err: any) {
        clearTimeout(timeoutId);
        return {
          ok: false,
          errorMessage: err?.message || 'error',
          retryable: true,
        };
      }
    }
  );

  if (execution.ok && execution.data) {
    return execution.data;
  }

  return {
    transcript: '',
    confidence: 0,
    unclear: true,
    reason: 'Speech transcription service temporarily unavailable',
    provider: 'unavailable',
  };
}
