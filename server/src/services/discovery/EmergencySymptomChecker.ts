// ============================================
// EmergencySymptomChecker
// Screens for red-flag symptoms BEFORE any appointment discovery flow.
// Never falsely reassures or delays emergency care.
// ============================================

export interface EmergencyCheckResult {
  isEmergency: boolean;
  matchedSignals: string[];
  message: string;
}

const EMERGENCY_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'chest pain', regex: /\b(chest\s+pain|chest\s+tightness|crushing\s+chest|chest\s+pressure|heart\s+attack)\b/i },
  {
    label: 'severe breathing difficulty',
    regex: /\b(can'?t\s+breathe|cannot\s+breathe|difficulty\s+breathing|severe\s+shortness\s+of\s+breath|struggling\s+to\s+breathe|gasping|choking)\b/i,
  },
  {
    label: 'stroke warning signs',
    regex: /\b(stroke|face\s+drooping|facial\s+droop|slurred\s+speech|one[- ]sided\s+weakness|sudden\s+numbness|paralysis)\b/i,
  },
  {
    label: 'unconsciousness or seizure',
    regex: /\b(unconscious|passed\s+out|not\s+responding|unresponsive|seizure|convulsion|fits)\b/i,
  },
  {
    label: 'severe bleeding or trauma',
    regex: /\b(severe\s+bleeding|heavy\s+bleeding|uncontrolled\s+bleeding|vomiting\s+blood|coughing\s+up\s+blood|major\s+head\s+injury)\b/i,
  },
  {
    label: 'anaphylaxis or severe allergic reaction',
    regex: /\b(throat\s+swelling|tongue\s+swelling|anaphylaxis|severe\s+allergic\s+reaction)\b/i,
  },
  {
    label: 'self-harm or acute crisis',
    regex: /\b(suicidal|want\s+to\s+die|kill\s+myself|self[- ]harm|overdose)\b/i,
  },
];

export function checkEmergencySymptoms(text: string): EmergencyCheckResult {
  const input = (text || '').trim();
  if (!input) {
    return { isEmergency: false, matchedSignals: [], message: '' };
  }

  const matchedSignals: string[] = [];
  for (const pat of EMERGENCY_PATTERNS) {
    if (pat.regex.test(input)) {
      matchedSignals.push(pat.label);
    }
  }

  if (matchedSignals.length === 0) {
    return { isEmergency: false, matchedSignals: [], message: '' };
  }

  const message =
    `🚨 **URGENT EMERGENCY MEDICAL ATTENTION NEEDED**\n\n` +
    `The symptoms you mentioned (${matchedSignals.join(', ')}) can indicate a serious medical emergency. ` +
    `I have stopped routine appointment search so there is no delay in your care.\n\n` +
    `**Please act immediately:**\n` +
    `1. **Call 112** (India Emergency Helpline) or local ambulance services right now.\n` +
    `2. Go to the nearest hospital Emergency Room immediately — do not wait for a routine clinic slot.\n` +
    `3. Do not drive yourself; ask a family member or nearby person to help.\n\n` +
    `If you are in emotional crisis, you can also reach India's Tele-MANAS helpline at **14416** or **112**.`;

  return {
    isEmergency: true,
    matchedSignals,
    message,
  };
}
