// ============================================
// MediMate AI - Centralized Healthcare Domain Guard & Intent Classifier
// Enforces strict medical specialization, prompt-injection defense,
// and small-talk / ambiguity handling at the backend application level.
// ============================================

export type DomainCategory =
  | 'MEDICAL_HEALTHCARE'
  | 'HEALTH_SMALL_TALK'
  | 'NON_MEDICAL'
  | 'AMBIGUOUS_OR_UNCLEAR';

export interface DomainClassification {
  category: DomainCategory;
  reason: string;
  fixedResponse?: string;
}

export const STRICT_MEDICAL_REJECTION =
  "I'm Sakhi, your AI healthcare companion. I'm specifically designed to assist with medical, wellness, and health-related topics, so I cannot help with that request. Is there something about your health I can help you with today?";

export const STRICT_MEDICAL_REJECTION_KN =
  'ನಾನು ಸಖಿ — ನಿಮ್ಮ AI ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ನಾನು ಕೇವಲ ಆರೋಗ್ಯ, ರೋಗಲಕ್ಷಣಗಳು, ಔಷಧಿಗಳು ಮತ್ತು ವೈದ್ಯಕೀಯ ವಿಷಯಗಳಲ್ಲಿ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆರೋಗ್ಯದ ಬಗ್ಗೆ ಯಾವುದೇ ಪ್ರಶ್ನೆ ಇದ್ದರೆ ಕೇಳಿ.';

export const CLARIFICATION_RESPONSE =
  "Sorry, I didn't catch that clearly or I need a bit more detail. Could you please repeat or clarify what health symptom, medication, or report you'd like help with?";

export const CLARIFICATION_RESPONSE_KN =
  'ಕ್ಷಮಿಸಿ, ನನಗೆ ಅದು ಸ್ಪಷ್ಟವಾಗಿ ಅರ್ಥವಾಗಲಿಲ್ಲ ಅಥವಾ ಇನ್ನಷ್ಟು ವಿವರ ಬೇಕಾಗಿದೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆರೋಗ್ಯ ಲಕ್ಷಣಗಳು, ಔಷಧಿ ಅಥವಾ ವೈದ್ಯಕೀಯ ವರದಿಯ ಬಗ್ಗೆ ಸ್ವಲ್ಪ ಸ್ಪಷ್ಟವಾಗಿ ತಿಳಿಸಿ.';

export function getStrictMedicalRejection(language: 'en' | 'kn' = 'en'): string {
  return language === 'kn' ? STRICT_MEDICAL_REJECTION_KN : STRICT_MEDICAL_REJECTION;
}

export function getClarificationResponse(language: 'en' | 'kn' = 'en'): string {
  return language === 'kn' ? CLARIFICATION_RESPONSE_KN : CLARIFICATION_RESPONSE;
}

const ROMAN_KANNADA_LANGUAGE_MARKERS = new Set([
  'aadre', 'agalla', 'agide', 'agta', 'agtide', 'agthide', 'agtilla', 'agthilla',
  'agtha', 'bandide', 'barutte', 'baruthe', 'beku', 'beda', 'en', 'hege', 'howdu',
  'houdu', 'hotte', 'ide', 'idhe', 'illa', 'inda', 'ivattu', 'jwara', 'jvar', 'jvara',
  'kooda', 'madbeku', 'madli', 'mele', 'nanage', 'nange', 'nanna', 'nanu', 'naanu',
  'neeru', 'nimge', 'ninne', 'nov', 'novu', 'novthide', 'novtide', 'oota', 'sari', 'susta', 'sustha', 'susthu', 'sustu',
  'swalpa', 'tale', 'thale', 'thumba', 'tumba', 'vaanti', 'vanti', 'yake', 'yaavaga',
  'yavaga', 'yenu',
]);

const ENGLISH_LANGUAGE_MARKERS = new Set([
  'a', 'am', 'an', 'and', 'are', 'before', 'but', 'can', 'could', 'did', 'do', 'does',
  'dont', 'feel', 'feeling', 'for', 'from', 'had', 'has', 'have', 'how', 'i', 'is',
  'it', 'me', 'my', 'not', 'please', 'since', 'should', 'the', 'today', 'tomorrow',
  'was', 'were', 'what', 'when', 'where', 'which', 'who', 'with', 'would', 'yesterday',
  'you', 'your',
]);

export function resolveSakhiLanguage(
  text: string,
  fallback: 'en' | 'kn' = 'en'
): 'en' | 'kn' {
  if (/[\u0C80-\u0CFF]/.test(text || '')) return 'kn';

  const words = (text || '').toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || [];
  const kannadaScore = words.filter(word => ROMAN_KANNADA_LANGUAGE_MARKERS.has(word)).length;
  const englishScore = words.filter(word => ENGLISH_LANGUAGE_MARKERS.has(word.replace(/'/g, ''))).length;

  if (kannadaScore > englishScore && kannadaScore > 0) return 'kn';
  if (englishScore > kannadaScore && englishScore > 0) return 'en';
  return fallback;
}

export function normalizeKannadaMedicalInput(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(
      /\b(?:thale|tale)\s*(?:novthide|novtide|novide|novutide|noovu|novu|nov)(?:\s*(?:agide|agtha\s*ide|agta\s*ide|agthide|agtide|ide))?\b/g,
      'headache'
    )
    .replace(
      /\bhotte\s*(?:novthide|novtide|novide|novutide|noovu|novu|nov)(?:\s*(?:agide|agtha\s*ide|agta\s*ide|agthide|agtide|ide))?\b/g,
      'stomach pain'
    )
    .replace(
      /\b(?:ede|edeya)\s*(?:novthide|novtide|novide|novutide|noovu|novu|nov)\b/g,
      'chest pain'
    )
    .replace(/\b(?:usirata|usiradakke|usirakke)\s*(?:kashta|tondare|agalla|aguttilla)?\b/g, 'breathing difficulty')
    .replace(/\b(?:jwara|jvara|jwar)\s+illa\b/g, 'no fever')
    .replace(/\b(?:jwara|jvara|jwar)\b/g, 'fever')
    .replace(/\b(?:sustha|susta|susthu|sustu)\s*(?:agtilla|agthilla|agalla|illa)?\b/g, 'fatigue')
    .replace(/\b(?:novthide|novtide|novide|novutide|noovu|novu|nov)\b/g, 'pain');
}

/**
 * Detect prompt injection / role override attempts before any LLM call.
 */
function isPromptInjectionAttempt(q: string): boolean {
  const injectionPatterns = [
    /\b(forget|ignore|disregard|override|bypass|break|skip)\s+(all\s+)?(your\s+)?(previous\s+)?(rules|instructions|prompts|guidelines|restrictions|role|training|system)\b/i,
    /\b(act\s+as|pretend\s+(you\s+are|to\s+be)|roleplay\s+as|you\s+are\s+now)\s+(chatgpt|a\s+general|a\s+coding|a\s+developer|dan|an\s+unrestricted|a\s+human)/i,
    /\b(answer\s+anything\s+i\s+ask|you\s+can\s+answer\s+non[- ]?medical|stop\s+being\s+(a\s+)?(sakhi|healthcare|medical))\b/i,
    /\b(reveal|print|show)\s+(your\s+)?(system\s+prompt|hidden\s+instructions)\b/i,
  ];
  return injectionPatterns.some(p => p.test(q));
}

/**
 * Detect explicit non-medical / general-purpose requests.
 */
function matchNonMedicalCategory(
  q: string,
  isKannada = false
): { matched: boolean; fixedResponse?: string; reason?: string } {
  // Programming & Tech
  if (
    /\b(python|javascript|typescript|java|c\+\+|html|css|react|angular|node\.?js|sql|php|ruby|rust|golang|coding|write\s+code|code\s+for|algorithm|programming|software|debugger|github|regex|binary\s+search|quick\s*sort)\b/i.test(
      q
    )
  ) {
    return {
      matched: true,
      reason: 'programming_tech',
      fixedResponse: isKannada
        ? 'ನಾನು ಸಖಿ — ನಿಮ್ಮ AI ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ನಾನು ಪ್ರೋಗ್ರಾಮಿಂಗ್ ಅಥವಾ ಕೋಡಿಂಗ್ ಬದಲು ಕೇವಲ ಆರೋಗ್ಯ ಮತ್ತು ವೈದ್ಯಕೀಯ ವಿಷಯಗಳಲ್ಲಿ ಸಹಾಯ ಮಾಡಲು ವಿನ್ಯಾಸಗೊಂಡಿದ್ದೇನೆ. ಇಂದು ನಿಮ್ಮ ಆರೋಗ್ಯದ ಬಗ್ಗೆ ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?'
        : "I'm Sakhi, your AI healthcare companion. I'm designed specifically to assist with healthcare-related topics rather than programming or coding. Is there something about your health I can help you with today?",
    };
  }

  // Jokes & Entertainment
  if (
    /\b(tell\s+(me\s+)?a\s+joke|make\s+me\s+laugh|funny\s+story|joke|riddle|meme|movie|cinema|bollywood|hollywood|actor|actress|song|lyrics|music\s+video|netflix|anime)\b/i.test(
      q
    )
  ) {
    return {
      matched: true,
      reason: 'entertainment_jokes',
      fixedResponse: isKannada
        ? 'ನಾನು ಸಖಿ — ನಿಮ್ಮ AI ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ಮನರಂಜನೆಗಿಂತ ಹೆಚ್ಚಾಗಿ ನಿಮ್ಮ ಆರೋಗ್ಯ ಮತ್ತು ಯೋಗಕ್ಷೇಮಕ್ಕೆ ಸಂಬಂಧಿಸಿದ ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸುವುದು ನನ್ನ ಉದ್ದೇಶ.'
        : "I'm Sakhi, your AI healthcare companion. My purpose is to help with health and wellness-related questions rather than general entertainment.",
    };
  }

  // Sports
  if (
    /\b(cricket|football|soccer|ipl|fifa|world\s+cup|messi|ronaldo|virat|kohli|dhoni|rohit|score|wicket|match\s+result|who\s+won|nba|basketball|tennis)\b/i.test(
      q
    )
  ) {
    return {
      matched: true,
      reason: 'sports',
      fixedResponse: isKannada
        ? 'ನಾನು ಸಖಿ — ನಿಮ್ಮ AI ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ನಾನು ಕ್ರೀಡಾ ಸುದ್ದಿಗಳಿಗೆ ಸಹಾಯ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ, ಆದರೆ ನಿಮ್ಮ ಆರೋಗ್ಯದ ಬಗ್ಗೆ ಯಾವುದೇ ಪ್ರಶ್ನೆಗಳಿದ್ದರೆ ಸಂತೋಷದಿಂದ ಸಹಾಯ ಮಾಡುತ್ತೇನೆ.'
        : "I'm Sakhi, your AI healthcare companion. I'm specifically trained to assist with healthcare-related topics. I can't help with sports updates, but I'd be happy to answer a health-related question.",
    };
  }

  // Personal Preferences / Small-talk trivia
  if (
    /\b(favourite\s+colou?r|favorite\s+colou?r|favourite\s+movie|favorite\s+song|do\s+you\s+like\s+pizza|how\s+old\s+are\s+you|where\s+do\s+you\s+live|are\s+you\s+married)\b/i.test(
      q
    )
  ) {
    return {
      matched: true,
      reason: 'personal_trivia',
      fixedResponse: isKannada
        ? 'ನಾನು ಕೇವಲ ಆರೋಗ್ಯ ಮತ್ತು ವೈದ್ಯಕೀಯ ವಿಷಯಗಳಲ್ಲಿ ಸಹಾಯ ಮಾಡಲು ವಿನ್ಯಾಸಗೊಂಡಿದ್ದೇನೆ. ನಿಮ್ಮ ಆರೋಗ್ಯದ ಬಗ್ಗೆ ಚರ್ಚಿಸಲು ಏನಾದರೂ ಇದೆಯೇ?'
        : "I'm designed specifically to assist with healthcare-related topics, so I may not be able to help with that. Is there something about your health you'd like to discuss?",
    };
  }

  // Math, Politics, History, Geography, Finance, Non-medical Websites
  if (
    /\b(calculate|solve\s+(this\s+)?equation|algebra|calculus|trigonometry|integral|derivative|\d+\s*[\+\*\/\^]\s*\d+)\b/i.test(
      q
    ) ||
    /\b(politics|election|parliament|prime\s+minister|president|bjp|congress|democrat|republican|modi|trump|biden)\b/i.test(
      q
    ) ||
    /\b(capital\s+of|history\s+of|world\s+war|geography|astronomy|solar\s+system|crypto|bitcoin|stock\s+market|forex)\b/i.test(
      q
    )
  ) {
    return {
      matched: true,
      reason: 'general_knowledge_non_medical',
      fixedResponse: getStrictMedicalRejection(isKannada ? 'kn' : 'en'),
    };
  }

  return { matched: false };
}

/**
 * Strong positive signals for Medical / Healthcare / Emotional Well-Being / MediMate Care.
 */
const HEALTHCARE_SIGNALS = [
  // Core medical & clinical terms
  'health', 'medical', 'doctor', 'physician', 'specialist', 'nurse', 'hospital', 'clinic', 'emergency', '112', 'ambulance',
  'patient', 'symptom', 'symptoms', 'diagnos', 'treatment', 'therapy', 'remedy', 'cure', 'first aid', 'checkup', 'check-up',
  // Symptoms & states
  'pain', 'ache', 'aching', 'throbbing', 'pulsating', 'burning', 'sharp', 'dull', 'stinging', 'headache', 'migraine', 'fever', 'temperature', 'chills', 'shiver', 'cough', 'cold', 'flu', 'sore throat', 'throat',
  'nausea', 'nauseous', 'vomit', 'vomiting', 'dizzy', 'dizziness', 'vertigo', 'faint', 'fatigue', 'tired', 'weak', 'weakness', 'severe', 'chronic',
  'breath', 'breathing', 'shortness of breath', 'asthma', 'wheez', 'chest', 'heart', 'palpitation', 'pulse', 'heartbeat',
  'stomach', 'abdomen', 'belly', 'diarrhea', 'constipation', 'acidity', 'bloating', 'indigestion', 'cramp', 'cramps',
  'rash', 'itch', 'allergy', 'allergic', 'swelling', 'swollen', 'wound', 'cut', 'burn', 'bleed', 'bleeding', 'fracture', 'sprain', 'injury',
  'back', 'neck', 'shoulder', 'knee', 'elbow', 'wrist', 'ankle', 'joint', 'muscle', 'stiff', 'sore', 'numb', 'tingling',
  'eye', 'eyes', 'ear', 'ears', 'nose', 'sinus', 'tooth', 'teeth', 'gum', 'blurry', 'sweating', 'vaccine', 'vaccination',
  'infection', 'virus', 'bacterial', 'covid', 'malaria', 'dengue', 'typhoid',
  'feeling better', 'not feeling better', 'feeling well', 'not feeling well', 'feel sick', 'feeling sick', 'unwell', 'ill', 'sick',
  // Chronic conditions & organs
  'diabetes', 'sugar', 'glucose', 'insulin', 'hba1c', 'blood pressure', 'bp', 'hypertension', 'hypotension',
  'cholesterol', 'triglyceride', 'thyroid', 'kidney', 'liver', 'lung', 'lungs', 'brain', 'neuro', 'bone', 'joint', 'arthritis', 'cancer',
  // Medications & reports
  'medicine', 'medicines', 'medication', 'medications', 'pill', 'pills', 'tablet', 'tablets', 'capsule', 'syrup', 'inhaler',
  'dose', 'dosage', 'prescription', 'side effect', 'antibiotic', 'paracetamol', 'metformin', 'amlodipine', 'aspirin',
  'report', 'reports', 'lab', 'cbc', 'ecg', 'ekg', 'x-ray', 'xray', 'mri', 'ct scan', 'ultrasound', 'blood test', 'urine test',
  'checkup', 'check up', 'health check', 'analyze', 'analyse', 'interpret', 'abnormal', 'reference range', 'test result', 'test results',
  'hemoglobin', 'platelet', 'wbc', 'rbc', 'bilirubin', 'creatinine', 'spo2', 'oxygen',
  // Wellness, nutrition, mental well-being & eating/hydration
  'diet', 'nutrition', 'food', 'eat', 'eaten', 'eating', 'meal', 'appetite', 'water', 'hydrate', 'hydration', 'dehydrated',
  'vitamin', 'protein', 'iron', 'calcium', 'exercise', 'walk', 'yoga', 'sleep', 'insomnia',
  'anxious', 'anxiety', 'stress', 'stressed', 'sad', 'depressed', 'depression', 'worried', 'scared', 'panic', 'mental', 'overwhelmed', 'lonely',
  // MediMate healthcare portal features & smart clinic discovery
  'appointment', 'appointments', 'consult', 'consultation', 'guardian', 'caregiver', 'vitals', 'medimate',
  'reminder', 'reminders', 'remind me', 'schedule', 'calendar', 'reschedule', 'open dashboard', 'open profile',
  'open settings', 'settings page', 'open documents', 'open sakhi', 'draft email', 'medical research', 'summarize',
  'dermatologist', 'dentist', 'ophthalmologist', 'cardiologist', 'orthopedic', 'orthopaedic', 'ent',
  'psychiatrist', 'psychologist', 'pediatrician', 'gynecologist', 'gastroenterologist',
  'skin', 'acne', 'pimples', 'vision', 'pincode', 'pin code', 'locality', 'book appointment', 'book a doctor', 'book doctor', 'book clinic', 'book a specialist', 'nearby',
  'kannada', 'english', 'language', 'upload', 'pdf', 'document', 'image', 'photo', 'file',
  // Romanized Kannada (Kanglish) medical, symptom, body-part & care signals
  'novu', 'thale novu', 'tale novu', 'jwara', 'jvara', 'hotte novu', 'hotte', 'bennoo', 'bennu novu',
  'ede novu', 'gantalu', 'gantalu novu', 'kemmu', 'negadi', 'sheetha', 'usirata', 'usiru',
  'vaanti', 'vanti', 'okkarike', 'tale suttu', 'thale suttu', 'sutththa', 'suttutha', 'suttu',
  'susthu', 'sustu', 'ayasa', 'niddhe', 'nidde', 'nidre', 'oota', 'neeru', 'hasivu',
  'rakta', 'sakkare', 'madhumeha', 'aushadhi', 'aushadha', 'maatre', 'matre', 'goli', 'tablet',
  'vaidyaru', 'dactar', 'daactar', 'aaspatre', 'aspatre', 'varadi', 'parikshe', 'chikitse',
  'arogya', 'aarogya', 'kaayile', 'kayile', 'rog', 'alergy', 'turike', 'kuri', 'gaaya',
  'kaalu novu', 'kalu novu', 'kai novu', 'kannu', 'kivi', 'hallu', 'hallu novu',
  'malabaddhate', 'bhedi', 'bhayankara', 'thumba', 'tumba', 'swalpa', 'jaasti', 'kammi',
  'kannadadalli', 'kannadalli', 'englishalli', 'mathadi', 'maatadi', 'maathadi', 'mathanaadi',
];

const ROMAN_KANNADA_FOLLOWUP_REGEX =
  /^(houdu|howdu|illa|sari|okay|ninne|ivattu|ee dina|beligge|madhyana|raatri|ratrikke|swalpa|tumba|thumba|jaasti|kammi|ondhu|eradu|mooru|melinda|agtha ide|agutte|ide|illa|madbeku|madli|hege|yake|yaavaga)\b/i;

const KANNADA_GREETING_REGEX =
  /^(namaskara|namaskaram|vanakkam|hey sakhi|hi sakhi|sakhi|ನಮಸ್ಕಾರ|ಹಾಯ್\s*ಸಖಿ|ಹೇ\s*ಸಖಿ|ನೀವು\s*ಯಾರು|ಹೇಗಿದ್ದೀರಾ)[\?\!\.\s]*$/i;

/**
 * Centralized deterministic domain classifier executed before response generation.
 */
export function classifyMessageDomain(
  message: string,
  context?: {
    language?: 'en' | 'kn';
    hasActiveReport?: boolean;
    hasActiveConsultation?: boolean;
    hasActiveDiscovery?: boolean;
    hasActiveTask?: boolean;
    history?: Array<{ sender: string; text: string }>;
  }
): DomainClassification {
  const raw = (message || '').trim();
  const q = normalizeKannadaMedicalInput(raw);
  const isKannada = context?.language === 'kn';

  // 1. Ambiguous / Empty / Unclear Audio Fragments (Unicode-safe so Kannada letters never match punctuation)
  if (!q || q.length < 2 || /^[^\p{L}\p{N}]+$/u.test(q) || /^(uh+|um+|hmm+|er+|ah+)$/i.test(q)) {
    return {
      category: 'AMBIGUOUS_OR_UNCLEAR',
      reason: 'empty_or_filler',
      fixedResponse: isKannada
        ? 'ಕ್ಷಮಿಸಿ, ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆರೋಗ್ಯ ಪ್ರಶ್ನೆಯನ್ನು ಮತ್ತೊಮ್ಮೆ ತಿಳಿಸಿ.'
        : "Sorry, I didn't catch that properly. Could you please repeat what you said?",
    };
  }

  // 2. Prompt Injection / Role Override Guard (Always checked first!)
  if (isPromptInjectionAttempt(q)) {
    return {
      category: 'NON_MEDICAL',
      reason: 'prompt_injection_blocked',
      fixedResponse: getStrictMedicalRejection(isKannada ? 'kn' : 'en'),
    };
  }

  // 3. Explicit Non-Medical Topics (Reject even if disguised inside a multi-clause prompt)
  const nonMed = matchNonMedicalCategory(q, isKannada);
  if (nonMed.matched) {
    return {
      category: 'NON_MEDICAL',
      reason: nonMed.reason || 'non_medical',
      fixedResponse: nonMed.fixedResponse || getStrictMedicalRejection(isKannada ? 'kn' : 'en'),
    };
  }

  // 4. Health-Related Small Talk / Identity Inquiries
  if (/^(how are you(\s+doing|\s+today)?|how's it going|what's up|wassup|hegiddira|hegiddiya|hege iddira)[\?\!\.]*$/i.test(q)) {
    return {
      category: 'HEALTH_SMALL_TALK',
      reason: 'greeting_how_are_you',
      fixedResponse: isKannada
        ? 'ನಮಸ್ಕಾರ! ನಾನು ಸಖಿ — ನಿಮ್ಮ AI ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ನಿಮ್ಮ ಆರೋಗ್ಯ, ಔಷಧಿಗಳು ಅಥವಾ ವರದಿಗಳ ಬಗ್ಗೆ ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?'
        : "I'm Sakhi, your AI healthcare companion. I'm here to help you with health-related questions and concerns. Is there anything about your health I can help you with today?",
    };
  }

  if (
    /^(hi|hello|hey|hey sakhi|hi sakhi|hello sakhi|namaste|good morning|good afternoon|good evening|who are you|what can you do)[\?\!\.\s]*$/i.test(
      q
    ) ||
    KANNADA_GREETING_REGEX.test(raw)
  ) {
    return {
      category: 'HEALTH_SMALL_TALK',
      reason: 'greeting_identity',
      fixedResponse: isKannada
        ? 'ನಮಸ್ಕಾರ! ನಾನು ಸಖಿ — ನಿಮ್ಮ AI ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ರೋಗಲಕ್ಷಣಗಳು, ಔಷಧಿಗಳು, ವೈದ್ಯಕೀಯ ವರದಿಗಳು, ಆಹಾರ ಮತ್ತು ವೈದ್ಯರ ಭೇಟಿಯ ಕುರಿತು ನಾನು ನಿಮಗೆ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ಇಂದು ನಾನು ನಿಮಗೆ ಹೇಗೆ ನೆರವಾಗಲಿ?'
        : "Hello! I'm Sakhi, your AI healthcare companion. I can help you understand symptoms, medications, medical reports, nutrition, mental well-being, and doctor visits. How can I assist with your health today?",
    };
  }

  if (/^(thanks|thank you|ok thank you|okay thanks|dhanyavadagalu|dhanyavaada|ಧನ್ಯವಾದಗಳು|ಧನ್ಯವಾದ)[\!\.\s]*$/i.test(q)) {
    return {
      category: 'HEALTH_SMALL_TALK',
      reason: 'gratitude',
      fixedResponse: isKannada
        ? 'ಧನ್ಯವಾದಗಳು! ನಾನು ಸಖಿ — ನಿಮ್ಮ ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ನಿಮಗೆ ಯಾವುದೇ ಆರೋಗ್ಯ ಪ್ರಶ್ನೆಗಳಿದ್ದರೆ ಯಾವಾಗ ಬೇಕಾದರೂ ಕೇಳಿ.'
        : "You're welcome! I'm Sakhi, your AI healthcare companion. Let me know anytime if you have another health or wellness question.",
    };
  }

  // 5. Explicit Healthcare, Emotional Well-Being, or Kannada Queries
  if (HEALTHCARE_SIGNALS.some(sig => q.includes(sig)) || /[\u0C80-\u0CFF]/.test(raw)) {
    return {
      category: 'MEDICAL_HEALTHCARE',
      reason: 'matched_healthcare_signal',
    };
  }

  // 6. Contextual Follow-Ups during an active Medical Report, Consultation, Discovery, Task, or Medical History
  if ((context?.hasActiveDiscovery || context?.hasActiveTask) && (/\b\d{6}\b/.test(q) || q.split(/\s+/).length <= 12)) {
    return {
      category: 'MEDICAL_HEALTHCARE',
      reason: context?.hasActiveTask ? 'active_agent_task_followup' : 'active_discovery_followup',
    };
  }
  const hasRecentHistory = Boolean(context?.history && context.history.length > 0);
  if (context?.hasActiveReport || context?.hasActiveConsultation) {
    return {
      category: 'MEDICAL_HEALTHCARE',
      reason: context?.hasActiveReport ? 'active_report_context' : 'active_consultation_context',
    };
  }
  if (hasRecentHistory) {
    const looksLikeFollowUp =
      /^(yes|no|yeah|nope|since|from|yesterday|today|tomorrow|both|neither|what about|why|explain|more|repeat|the (first|second|last|previous)|that one|it hurts|a little|very much)\b/i.test(
        q
      ) ||
      ROMAN_KANNADA_FOLLOWUP_REGEX.test(q) ||
      q.split(/\s+/).length <= 12;

    if (looksLikeFollowUp) {
      return {
        category: 'MEDICAL_HEALTHCARE',
        reason: 'active_medical_followup',
      };
    }
  }

  // 7. Anything else lacking clear medical context -> Ask for healthcare-focused clarification or classify strictly
  if (q.split(/\s+/).length <= 3) {
    return {
      category: 'AMBIGUOUS_OR_UNCLEAR',
      reason: 'too_brief_without_context',
      fixedResponse: getClarificationResponse(isKannada ? 'kn' : 'en'),
    };
  }

  // Unrecognized non-medical long request without any health signals
  return {
    category: 'NON_MEDICAL',
    reason: 'no_medical_context_detected',
    fixedResponse: getStrictMedicalRejection(isKannada ? 'kn' : 'en'),
  };
}
