// ============================================
// MediMate AI — Centralized Sakhi Voice State Manager
// Enforces deterministic voice pipeline transitions,
// prevents overlapping microphone/recognition sessions,
// and implements multi-alternative split-chunk wake-word matching.
// ============================================

export type CanonicalVoiceState =
  | 'IDLE'
  | 'INITIALIZING'
  | 'WAITING_FOR_WAKE_WORD'
  | 'LISTENING'
  | 'RECORDING'
  | 'TRANSCRIBING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'ERROR';

export type LegacySakhiVoiceState =
  | 'idle'
  | 'wake_listening'
  | 'wake_detected'
  | 'query_listening'
  | 'barge_in'
  | 'processing'
  | 'speaking'
  | 'error';

export type RecognitionSessionMode = 'none' | 'wake' | 'query' | 'barge_in';

export type MicInitStatus = 'uninitialized' | 'ready' | 'gesture_required' | 'failed';
export type WakeEngineStatus = 'inactive' | 'arming' | 'listening' | 'detected' | 'suspended' | 'error';
export type AiProcessingStatus = 'idle' | 'processing' | 'completed' | 'error';
export type PlaybackStatus = 'idle' | 'speaking' | 'paused' | 'muted';

export interface VoiceTransitionEntry {
  from: CanonicalVoiceState;
  to: CanonicalVoiceState;
  reason: string;
  sessionId: number;
  at: string;
}

export interface VoiceDiagnosticSnapshot {
  canonicalState: CanonicalVoiceState;
  legacyState: LegacySakhiVoiceState;
  permissionState: 'prompt' | 'granted' | 'denied' | 'unsupported';
  micInitStatus: MicInitStatus;
  wakeEngineStatus: WakeEngineStatus;
  recognitionSessionMode: RecognitionSessionMode;
  activeSessionId: number;
  rawTranscript: string;
  processedTranscript: string;
  aiProcessingStatus: AiProcessingStatus;
  playbackStatus: PlaybackStatus;
  lastError: string | null;
  history: VoiceTransitionEntry[];
}

export const ALLOWED_VOICE_TRANSITIONS: Record<CanonicalVoiceState, CanonicalVoiceState[]> = {
  IDLE: ['IDLE', 'INITIALIZING', 'WAITING_FOR_WAKE_WORD', 'LISTENING', 'PROCESSING', 'SPEAKING', 'ERROR'],
  INITIALIZING: ['IDLE', 'WAITING_FOR_WAKE_WORD', 'LISTENING', 'RECORDING', 'ERROR'],
  WAITING_FOR_WAKE_WORD: ['IDLE', 'INITIALIZING', 'WAITING_FOR_WAKE_WORD', 'LISTENING', 'RECORDING', 'PROCESSING', 'SPEAKING', 'ERROR'],
  LISTENING: ['IDLE', 'WAITING_FOR_WAKE_WORD', 'RECORDING', 'TRANSCRIBING', 'PROCESSING', 'SPEAKING', 'ERROR'],
  RECORDING: ['IDLE', 'WAITING_FOR_WAKE_WORD', 'TRANSCRIBING', 'PROCESSING', 'SPEAKING', 'ERROR'],
  TRANSCRIBING: ['IDLE', 'WAITING_FOR_WAKE_WORD', 'PROCESSING', 'SPEAKING', 'ERROR'],
  PROCESSING: ['IDLE', 'WAITING_FOR_WAKE_WORD', 'LISTENING', 'SPEAKING', 'ERROR'],
  SPEAKING: ['IDLE', 'WAITING_FOR_WAKE_WORD', 'LISTENING', 'SPEAKING', 'ERROR'],
  ERROR: ['IDLE', 'INITIALIZING', 'WAITING_FOR_WAKE_WORD', 'LISTENING', 'ERROR'],
};

export function canTransitionVoiceState(
  from: CanonicalVoiceState,
  to: CanonicalVoiceState
): boolean {
  return ALLOWED_VOICE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function mapCanonicalToLegacyVoiceState(
  canonical: CanonicalVoiceState,
  sessionMode: RecognitionSessionMode,
  isWakeDetectedMoment = false
): LegacySakhiVoiceState {
  if (isWakeDetectedMoment) return 'wake_detected';
  switch (canonical) {
    case 'IDLE':
      return 'idle';
    case 'INITIALIZING':
      return sessionMode === 'query' ? 'query_listening' : 'wake_listening';
    case 'WAITING_FOR_WAKE_WORD':
      return 'wake_listening';
    case 'LISTENING':
    case 'RECORDING':
      return 'query_listening';
    case 'TRANSCRIBING':
    case 'PROCESSING':
      return 'processing';
    case 'SPEAKING':
      return sessionMode === 'barge_in' ? 'barge_in' : 'speaking';
    case 'ERROR':
      return 'error';
  }
}

export class VoiceStateManager {
  private _state: CanonicalVoiceState = 'IDLE';
  private _sessionMode: RecognitionSessionMode = 'none';
  private _sessionCounter = 0;
  private _activeSessionId = 0;
  private _history: VoiceTransitionEntry[] = [];
  private _lastError: string | null = null;

  get state(): CanonicalVoiceState {
    return this._state;
  }

  get sessionMode(): RecognitionSessionMode {
    return this._sessionMode;
  }

  get activeSessionId(): number {
    return this._activeSessionId;
  }

  get lastError(): string | null {
    return this._lastError;
  }

  get history(): VoiceTransitionEntry[] {
    return [...this._history];
  }

  allocateSession(mode: RecognitionSessionMode): number {
    this._sessionCounter += 1;
    this._activeSessionId = this._sessionCounter;
    this._sessionMode = mode;
    return this._activeSessionId;
  }

  invalidateCurrentSession(): number {
    this._sessionCounter += 1;
    this._activeSessionId = this._sessionCounter;
    this._sessionMode = 'none';
    return this._activeSessionId;
  }

  isSessionCurrent(sessionId: number): boolean {
    return sessionId === this._activeSessionId;
  }

  transition(
    to: CanonicalVoiceState,
    reason: string,
    opts?: { force?: boolean; sessionMode?: RecognitionSessionMode; error?: string | null }
  ): boolean {
    const from = this._state;
    if (!opts?.force && !canTransitionVoiceState(from, to)) {
      return false;
    }

    if (opts?.sessionMode !== undefined) {
      this._sessionMode = opts.sessionMode;
    } else if (to === 'IDLE' || to === 'ERROR') {
      this._sessionMode = 'none';
    }

    if (opts?.error !== undefined) {
      this._lastError = opts.error;
    } else if (to !== 'ERROR') {
      this._lastError = null;
    }

    this._state = to;
    this._history = [
      ...this._history.slice(-19),
      {
        from,
        to,
        reason,
        sessionId: this._activeSessionId,
        at: new Date().toISOString(),
      },
    ];
    return true;
  }

  reset(reason = 'reset'): void {
    this.invalidateCurrentSession();
    this.transition('IDLE', reason, { force: true, sessionMode: 'none', error: null });
  }
}

// ============================================
// Wake-Word Phrase & Split-Chunk Matcher
// ============================================

// Matches "Hey Sakhi", "Hi Sakhi", "Ok Sakhi", "Hello Sakhi", phonetic Web Speech variants,
// Kannada wake phrases, or standalone/leading "Sakhi" without triggering on unrelated sentences.
const WAKE_PHRASE_ANYWHERE_REGEX =
  /(?:^|[\s,.!?])(?:(?:hey|hai|hi|ok|okay|hello|ay|a)\s*[,.]?\s*)(?:sakhi|saki|saakhi|saaki|sakshi|sachi|sukhi|sake|sharkey|sookie|suki|saathi|sathi|sakh|sakhee|ಸಖಿ|ಸಖೀ)(?=$|[\s,.!?])/i;

const LEADING_SAKHI_REGEX =
  /^\s*(?:sakhi|saki|saakhi|saaki|sakshi|ಸಖಿ|ಸಖೀ)(?=$|[\s,.!?])/i;

const KANNADA_WAKE_REGEX = /(?:ಹೇ\s*ಸಖಿ|ಸಖಿ|ಸಖೀ)/;

export interface WakeMatchResult {
  matched: boolean;
  matchedPhrase: string;
  trailingQuery: string;
  isFinal: boolean;
  heardSnippet: string;
}

export function matchWakeText(text: string): {
  matched: boolean;
  matchedPhrase: string;
  trailingQuery: string;
} {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return { matched: false, matchedPhrase: '', trailingQuery: '' };
  }

  const m1 = clean.match(WAKE_PHRASE_ANYWHERE_REGEX);
  if (m1 && typeof m1.index === 'number') {
    const startIdx = m1.index;
    const matchedPhrase = m1[0].trim();
    const trailingQuery = clean
      .slice(startIdx + m1[0].length)
      .replace(/^[,.\s!?-]+/, '')
      .trim();
    return { matched: true, matchedPhrase, trailingQuery };
  }

  const m2 = clean.match(LEADING_SAKHI_REGEX);
  if (m2 && typeof m2.index === 'number') {
    const matchedPhrase = m2[0].trim();
    const trailingQuery = clean
      .slice(m2.index + m2[0].length)
      .replace(/^[,.\s!?-]+/, '')
      .trim();
    return { matched: true, matchedPhrase, trailingQuery };
  }

  const m3 = clean.match(KANNADA_WAKE_REGEX);
  if (m3 && typeof m3.index === 'number') {
    const matchedPhrase = m3[0].trim();
    const trailingQuery = clean
      .slice(m3.index + m3[0].length)
      .replace(/^[,.\s!?-]+/, '')
      .trim();
    return { matched: true, matchedPhrase, trailingQuery };
  }

  return { matched: false, matchedPhrase: '', trailingQuery: '' };
}

/**
 * Evaluates a Web Speech API `SpeechRecognitionResultList`-like collection across:
 * 1) The trailing 3-result sliding window (catches Chromium splitting "Hey" and "Sakhi" across results)
 * 2) All alternatives (0..n-1) on the latest result object
 */
export function matchWakeWordInResults(
  results: ArrayLike<{ isFinal?: boolean; length: number; [altIdx: number]: { transcript?: string } }>,
  startIndex = 0
): WakeMatchResult {
  const len = results?.length || 0;
  if (len === 0) {
    return { matched: false, matchedPhrase: '', trailingQuery: '', isFinal: false, heardSnippet: '' };
  }

  const windowStart = Math.max(startIndex, Math.max(0, len - 3));
  const combinedParts: string[] = [];
  for (let i = windowStart; i < len; i++) {
    const t = results[i]?.[0]?.transcript?.trim();
    if (t) combinedParts.push(t);
  }
  const combinedText = combinedParts.join(' ').trim();
  const latestObj = results[len - 1];
  const latestFinal = Boolean(latestObj?.isFinal);

  // Check primary combined sliding window first
  const combinedMatch = matchWakeText(combinedText);
  if (combinedMatch.matched) {
    return {
      matched: true,
      matchedPhrase: combinedMatch.matchedPhrase,
      trailingQuery: combinedMatch.trailingQuery,
      isFinal: latestFinal,
      heardSnippet: combinedText,
    };
  }

  // Check all SpeechRecognitionAlternatives of the latest result (including preceding segment + alternative)
  const prefixText = combinedParts.slice(0, -1).join(' ');
  const altCount = latestObj?.length || 0;
  for (let a = 0; a < altCount; a++) {
    const altTranscript = latestObj[a]?.transcript?.trim() || '';
    if (!altTranscript) continue;
    const candidate = prefixText ? `${prefixText} ${altTranscript}` : altTranscript;
    const m = matchWakeText(candidate);
    if (m.matched) {
      return {
        matched: true,
        matchedPhrase: m.matchedPhrase,
        trailingQuery: m.trailingQuery,
        isFinal: latestFinal,
        heardSnippet: candidate,
      };
    }
  }

  return {
    matched: false,
    matchedPhrase: '',
    trailingQuery: '',
    isFinal: latestFinal,
    heardSnippet: combinedText,
  };
}

export function redactTranscriptForLog(text: string): string {
  const clean = (text || '').trim();
  if (!clean) return '(empty)';
  return `[redacted:${clean.split(/\s+/).length} words]`;
}
