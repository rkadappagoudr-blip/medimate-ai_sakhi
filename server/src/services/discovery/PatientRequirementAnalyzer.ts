// ============================================
// PatientRequirementAnalyzer
// Guides conversational requirement gathering before clinic search.
// Asks only relevant follow-ups without overwhelming the patient.
// ============================================

import type { PatientRequirementState } from '../../../../shared/types.js';
import { checkEmergencySymptoms } from './EmergencySymptomChecker.js';
import { classifyMedicalSpecialty } from './MedicalSpecialtyClassifier.js';

export interface RequirementAnalysisOutput {
  state: PatientRequirementState;
  nextStep: 'emergency_stop' | 'ask_followup' | 'request_location' | 'ready_for_search';
  replyMessage: string;
  explicitLocationQuery?: string;
}

const BOOKING_INTENT_REGEX =
  /\b((book|schedule|consult|visit)\s+(an?\s+)?(appointment|doctor|clinic|consultation|visit|specialist|dermatologist|dentist|cardiologist|orthopedic|orthopaedic|ophthalmologist|ent(\s*specialist)?|physician|psychiatrist|psychologist|pediatrician|gynecologist|gastroenterologist)|find\s+(a\s+|an\s+|nearby\s+)?(doctor|clinic|hospital|specialist|dermatologist|dentist|cardiologist|orthopedic|orthopaedic|ophthalmologist|ent(\s*specialist)?|physician|psychiatrist|psychologist|pediatrician|gynecologist|gastroenterologist)|need\s+(to\s+see\s+)?(a\s+|an\s+)?(doctor|specialist|dermatologist|dentist|cardiologist|orthopedic|ophthalmologist|ent|physician|psychiatrist)|see\s+a\s+(doctor|specialist|dermatologist|dentist|cardiologist)|nearest\s+(clinic|hospital|doctor|specialist)|clinic\s+near\s+me|doctor\s+near\s+me|appointment\s+with)\b/i;

const EXPLICIT_SPECIALTY_REGEX =
  /\b(dermatologist|dentist|ophthalmologist|cardiologist|orthopedic|orthopaedic|ent\s*specialist|psychiatrist|psychologist|pediatrician|gynecologist|gastroenterologist|general\s+physician)\b/i;

const DURATION_REGEX =
  /\b(\d+\s*(day|days|week|weeks|month|months|hour|hours)|since\s+(yesterday|morning|last\s+\w+|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|today|yesterday|for\s+a\s+(few|couple)\s+(days|weeks)|past\s+\d+\s+\w+)\b/i;

const SEVERITY_REGEX = /\b(mild|slight|little|moderate|manageable|bad|severe|intense|unbearable|worsening|getting\s+worse|high|low)\b/i;

const PRIOR_CONSULT_YES_REGEX = /\b(yes|already\s+(saw|visited|consulted)|seen\s+a\s+doctor|visited\s+a\s+clinic|consulted\s+before)\b/i;
const PRIOR_CONSULT_NO_REGEX = /\b(no|haven'?t\s+(seen|consulted|visited)|first\s+time|not\s+yet)\b/i;

export function hasDiscoveryBookingIntent(message: string): boolean {
  return BOOKING_INTENT_REGEX.test(message || '');
}

function extractSeverity(text: string): 'mild' | 'moderate' | 'severe' | undefined {
  const lower = text.toLowerCase();
  if (/\b(severe|intense|unbearable|very\s+bad|extremely|worsening|getting\s+worse)\b/i.test(lower)) return 'severe';
  if (/\b(moderate|medium|somewhat|noticeable|quite)\b/i.test(lower)) return 'moderate';
  if (/\b(mild|slight|little|minor|light)\b/i.test(lower)) return 'mild';
  return undefined;
}

function extractSymptomsSegment(text: string): string {
  // Strip pure booking wrapper phrases to check if user actually described symptoms
  return text
    .replace(/\b(hi|hello|hey|sakhi|please|i\s+want\s+to|i\s+would\s+like\s+to|help\s+me|can\s+you|book\s+an?\s+appointment|find\s+a\s+doctor|near\s+me|for\s+me)\b/gi, ' ')
    .replace(/[,.\s]+/g, ' ')
    .trim();
}

function hasSubstantiveHealthConcern(text: string): boolean {
  if (EXPLICIT_SPECIALTY_REGEX.test(text)) return true;
  const stripped = extractSymptomsSegment(text);
  // Needs at least 1 meaningful health word beyond generic filler
  return (
    stripped.length >= 4 &&
    /\b(pain|ache|fever|cold|cough|skin|rash|itch|acne|tooth|teeth|gum|eye|vision|ear|throat|sinus|bone|joint|knee|back|neck|heart|bp|pressure|sugar|stomach|acidity|anxiety|stress|sleep|depression|pregnant|weakness|fatigue|dizzy|headache|allergy|infection|bleeding|swelling|burn|vomit|diarrhea|hair|child|baby|dermatologist|dentist|cardiologist|orthopedic|ophthalmologist|ent|physician|psychiatrist|specialist)\b/i.test(
      text
    )
  );
}

function extractLocationHintFromMessage(text: string): string | undefined {
  // Check for explicit 6-digit Indian PIN code or "near <place>" / "in <place>"
  const pinMatch = text.match(/\b(\d{6})\b/);
  if (pinMatch && !/\b(doctor|pain|fever|days?)\b/i.test(text)) {
    return text.trim();
  }
  const nearMatch = text.match(/\b(?:near|in|around|at)\s+([a-zA-Z0-9,\s-]{3,60})$/i);
  if (nearMatch) {
    const candidate = nearMatch[1].trim();
    if (!/\b(pain|morning|evening|night|days?|weeks?|body|stomach|head|chest)\b/i.test(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export function analyzePatientRequirement(
  message: string,
  prevState?: PatientRequirementState,
  language: 'en' | 'kn' = 'en'
): RequirementAnalysisOutput {
  const isKn = language === 'kn';
  const msg = (message || '').trim();

  // 1. Emergency Screening ALWAYS runs first across both current message and accumulated symptoms
  const combinedSymptoms = [prevState?.symptoms, msg].filter(Boolean).join(' ');
  const emergency = checkEmergencySymptoms(msg);
  if (emergency.isEmergency) {
    return {
      state: {
        ...prevState,
        stage: 'emergency',
        symptoms: combinedSymptoms,
        emergencyDetected: true,
      },
      nextStep: 'emergency_stop',
      replyMessage: isKn
        ? `🚨 **ತುರ್ತು ವೈದ್ಯಕೀಯ ಎಚ್ಚರಿಕೆ**\n\nನೀವು ತಿಳಿಸಿರುವ ಲಕ್ಷಣಗಳು ತಕ್ಷಣದ ವೈದ್ಯಕೀಯ ಚಿಕಿತ್ಸೆಯ ಅಗತ್ಯವನ್ನು ಸೂಚಿಸುತ್ತವೆ. ದಯವಿಟ್ಟು ತಕ್ಷಣ **112** ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ ಹತ್ತಿರದ ತುರ್ತು ಆಸ್ಪತ್ರೆಗೆ ತೆರಳಿ.`
        : emergency.message,
    };
  }

  // Handle reset if user starts a fresh booking request while already showing results
  const startingFresh =
    (!prevState || prevState.stage === 'idle' || prevState.stage === 'showing_results' || prevState.stage === 'emergency') &&
    hasDiscoveryBookingIntent(msg);

  const state: PatientRequirementState = startingFresh
    ? { stage: 'analyzing_symptoms', askedQuestions: [] }
    : { ...(prevState || { stage: 'analyzing_symptoms', askedQuestions: [] }) };

  // Extract explicit specialty if mentioned
  const specMatch = msg.match(EXPLICIT_SPECIALTY_REGEX);
  const explicitSpecialty = specMatch ? specMatch[1] : undefined;

  // If currently awaiting location, treat message as manual location unless user states new symptoms
  if (state.stage === 'awaiting_location' && !startingFresh) {
    if (hasSubstantiveHealthConcern(msg) && !/\b\d{6}\b/.test(msg)) {
      // User added extra symptom detail before giving location
      state.symptoms = [state.symptoms, msg].filter(Boolean).join('. ');
      const emergencyUpdate = checkEmergencySymptoms(state.symptoms);
      if (emergencyUpdate.isEmergency) {
        return {
          state: { ...state, stage: 'emergency', emergencyDetected: true },
          nextStep: 'emergency_stop',
          replyMessage: emergencyUpdate.message,
        };
      }
      const cls = classifyMedicalSpecialty(state.symptoms, explicitSpecialty || state.identifiedSpecialty);
      state.identifiedSpecialty = cls.specialty;
      state.specialtyConfidence = cls.confidence;
      state.specialtyReason = cls.reason;
      return {
        state,
        nextStep: 'request_location',
        replyMessage: isKn
          ? `ಈ ವಿವರವನ್ನು ಹಂಚಿಕೊಂಡಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು. ನಿಮ್ಮ ಲಕ್ಷಣಗಳ ಆಧಾರದ ಮೇಲೆ **${cls.specialty}** ಸೂಕ್ತ ಪ್ರಾರಂಭಿಕ ತಜ್ಞರಾಗಿರಬಹುದು.\n\nಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ **ಪ್ರಸ್ತುತ ಸ್ಥಳವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ** ಅಥವಾ **ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ನಮೂದಿಸಿ**.`
          : `Thank you for sharing that detail. Based on what you've described, a **${cls.specialty}** may be an appropriate starting point (${cls.disclaimer})\n\n` +
            `To find nearby clinics, please **share your current location** or **enter your area, city, or PIN code** below.`,
      };
    }

    const locQuery = msg.replace(/^(i\s+am\s+(in|at|near)|my\s+(location|area|city|pincode|pin\s*code)\s+is|location[:\s]+)\s*/i, '').trim();
    return {
      state,
      nextStep: 'ready_for_search',
      replyMessage: isKn
        ? `**${locQuery}** ಹತ್ತಿರದ **${state.identifiedSpecialty || 'General Physician'}** ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ...`
        : `Searching for suitable **${state.identifiedSpecialty || 'General Physician'}** clinics near **${locQuery}**...`,
      explicitLocationQuery: locQuery,
    };
  }

  // Update requirement slots from message
  if (hasSubstantiveHealthConcern(msg)) {
    state.symptoms = state.symptoms ? `${state.symptoms}; ${msg}` : msg;
  } else if (state.stage === 'analyzing_symptoms' && !state.symptoms && msg.length >= 3 && !hasDiscoveryBookingIntent(msg)) {
    // Patient answered the "what problem are you experiencing?" question directly
    state.symptoms = msg;
  }

  const durMatch = msg.match(DURATION_REGEX);
  if (durMatch) state.duration = durMatch[0];

  const sev = extractSeverity(msg);
  if (sev) state.severity = sev;

  if (PRIOR_CONSULT_YES_REGEX.test(msg)) state.priorConsult = 'yes';
  else if (PRIOR_CONSULT_NO_REGEX.test(msg)) state.priorConsult = 'no';

  const asked = new Set(state.askedQuestions || []);

  // Step A: Must know the health problem / symptoms (or requested specialty) first
  if (!state.symptoms && !explicitSpecialty) {
    asked.add('symptoms');
    state.stage = 'analyzing_symptoms';
    state.askedQuestions = Array.from(asked);
    return {
      state,
      nextStep: 'ask_followup',
      replyMessage: isKn
        ? 'ಖಂಡಿತ, ನಿಮಗೆ ಸೂಕ್ತವಾದ ವೈದ್ಯರು ಮತ್ತು ಕ್ಲಿನಿಕ್ ಹುಡುಕಲು ನಾನು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ದಯವಿಟ್ಟು ಮೊದಲು **ನಿಮಗೆ ಈಗ ಯಾವ ಆರೋಗ್ಯ ಸಮಸ್ಯೆ ಅಥವಾ ಲಕ್ಷಣಗಳು ಇವೆ** ಎಂಬುದನ್ನು ತಿಳಿಸಿ?'
        : `Of course, I'd be happy to help you find the right doctor and clinic. Before we look up clinics, could you tell me **what health problem or symptoms you're experiencing** right now?`,
    };
  }

  // Classify specialty once concern is known
  const cls = classifyMedicalSpecialty(state.symptoms || '', explicitSpecialty || state.identifiedSpecialty);
  state.identifiedSpecialty = cls.specialty;
  state.specialtyConfidence = cls.confidence;
  state.specialtyReason = cls.reason;

  // Step B: Ask concise relevant follow-up (duration + severity / associated symptoms) if not yet provided and not asked yet
  const missingDurationAndSeverity = !state.duration && !state.severity;
  if (missingDurationAndSeverity && !asked.has('duration_severity') && !explicitSpecialty) {
    asked.add('duration_severity');
    state.stage = 'analyzing_symptoms';
    state.askedQuestions = Array.from(asked);
    return {
      state,
      nextStep: 'ask_followup',
      replyMessage: isKn
        ? 'ನಿಮ್ಮ ವಿವರಗಳಿಗೆ ಧನ್ಯವಾದಗಳು. ಸರಿಯಾದ ವೈದ್ಯರನ್ನು ಸೂಚಿಸಲು ದಯವಿಟ್ಟು ತಿಳಿಸಿ:\n1. ಈ ಸಮಸ್ಯೆ **ಎಷ್ಟು ದಿನಗಳಿಂದ** ಇದೆ ಮತ್ತು ತೀವ್ರತೆ (ಕಡಿಮೆ / ಮಧ್ಯಮ / ಹೆಚ್ಚು) ಎಷ್ಟಿದೆ?\n2. ಇದರ ಜೊತೆಗೆ ಬೇರೆ ಲಕ್ಷಣಗಳಿವೆಯೇ?'
        : `I understand — thank you for sharing that. To help guide you to the right care:\n` +
          `1. **How long** have you been experiencing this, and **how severe** does it feel (mild, moderate, or severe)?\n` +
          `2. Have you noticed any other symptoms or already consulted a doctor for this?`,
    };
  }

  // If specialty is still ambiguous and we haven't asked a clarifying follow-up yet
  if (cls.confidence === 'ambiguous' && !asked.has('clarify_ambiguous') && !asked.has('duration_severity')) {
    asked.add('clarify_ambiguous');
    state.stage = 'analyzing_symptoms';
    state.askedQuestions = Array.from(asked);
    return {
      state,
      nextStep: 'ask_followup',
      replyMessage: isKn
        ? 'ದಯವಿಟ್ಟು **ಯಾವ ಮುಖ್ಯ ಲಕ್ಷಣ ನಿಮಗೆ ಹೆಚ್ಚು ತೊಂದರೆ ನೀಡುತ್ತಿದೆ**, ಅದು ಎಷ್ಟು ದಿನಗಳಿಂದ ಇದೆ ಎಂಬುದನ್ನು ಸ್ವಲ್ಪ ಸ್ಪಷ್ಟಪಡಿಸಿ.'
        : `Thank you for sharing. Could you briefly clarify **which main symptom bothers you most**, how long it has lasted, and how severe it feels? That will help me match the right type of clinic for you.`,
    };
  }

  // Step C: Enough requirement context gathered -> check if location was already included, else ask for location!
  const inlineLoc = extractLocationHintFromMessage(msg);
  if (inlineLoc && state.symptoms) {
    state.stage = 'awaiting_location';
    return {
      state,
      nextStep: 'ready_for_search',
      replyMessage: isKn
        ? `ನಿಮ್ಮ ಲಕ್ಷಣಗಳ ಆಧಾರದ ಮೇಲೆ **${cls.specialty}** ಸೂಕ್ತವಾಗಿರಬಹುದು. **${inlineLoc}** ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ...`
        : `Based on what you've described, a **${cls.specialty}** may be an appropriate starting point. Searching near **${inlineLoc}**...`,
      explicitLocationQuery: inlineLoc,
    };
  }

  state.stage = 'awaiting_location';
  state.askedQuestions = Array.from(asked);
  return {
    state,
    nextStep: 'request_location',
    replyMessage: isKn
      ? `ನಿಮ್ಮ ಲಕ್ಷಣಗಳ ಆಧಾರದ ಮೇಲೆ **${cls.specialty}** ಸೂಕ್ತ ಪ್ರಾರಂಭಿಕ ತಜ್ಞರಾಗಿರಬಹುದು.\n\nಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ **ಪ್ರಸ್ತುತ ಸ್ಥಳವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ** ಅಥವಾ **ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ನಮೂದಿಸಿ**.`
      : `Based on what you've described, a **${cls.specialty}** may be an appropriate starting point.\n\n` +
        `*Note: ${cls.disclaimer}*\n\n` +
        `To find nearby clinics with open status, road travel times, and fees, would you like to **share your current location** or **enter your area, city, or PIN code manually**?`,
  };
}
