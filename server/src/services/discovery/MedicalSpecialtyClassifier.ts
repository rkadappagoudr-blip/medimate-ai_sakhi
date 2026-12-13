// ============================================
// MedicalSpecialtyClassifier
// Maps patient symptoms to preliminary healthcare navigation categories.
// Never provides a medical diagnosis; defaults to General Physician when ambiguous.
// ============================================

export interface SpecialtyClassification {
  specialty: string;
  confidence: 'clear' | 'ambiguous';
  reason: string;
  disclaimer: string;
  osmSearchTags: string[];
  googleSearchKeyword: string;
}

interface SpecialtyRule {
  specialty: string;
  keywords: RegExp;
  osmSearchTags: string[];
  googleSearchKeyword: string;
}

const SPECIALTY_RULES: SpecialtyRule[] = [
  {
    specialty: 'General Surgeon',
    keywords: /\b(general\s+surgeon|surgeon)\b/i,
    osmSearchTags: ['general_surgery', 'surgeon', 'hospital', 'clinic'],
    googleSearchKeyword: 'general surgeon surgical clinic',
  },
  {
    specialty: 'Dermatologist',
    keywords: /\b(skin|rash|rashes|acne|pimple|pimples|itch|itching|eczema|psoriasis|hives|fungal|ringworm|hair\s+fall|dandruff|dermatolog|mole|pigmentation|urticaria)\b/i,
    osmSearchTags: ['dermatology', 'skin', 'clinic', 'doctors'],
    googleSearchKeyword: 'dermatologist skin clinic',
  },
  {
    specialty: 'Dentist',
    keywords: /\b(tooth|teeth|toothache|dental|dentist|gum|gums|cavity|cavities|root\s+canal|wisdom\s+tooth|jaw\s+pain|bleeding\s+gums)\b/i,
    osmSearchTags: ['dentist', 'dental'],
    googleSearchKeyword: 'dentist dental clinic',
  },
  {
    specialty: 'Ophthalmologist',
    keywords: /\b(eye|eyes|vision|blurry|blurred\s+vision|eye\s+pain|eye\s+irritation|red\s+eye|conjunctivitis|cataract|glaucoma|ophthalmolog|optometr|spectacles)\b/i,
    osmSearchTags: ['ophthalmology', 'optometry', 'eye', 'clinic'],
    googleSearchKeyword: 'ophthalmologist eye clinic',
  },
  {
    specialty: 'Cardiologist',
    keywords: /\b(heart|cardiac|cardiolog|palpitation|palpitations|irregular\s+heartbeat|hypertension|high\s+bp|blood\s+pressure|ecg|cholesterol|angina)\b/i,
    osmSearchTags: ['cardiology', 'heart', 'hospital', 'clinic'],
    googleSearchKeyword: 'cardiologist heart clinic',
  },
  {
    specialty: 'Neurologist',
    keywords: /\b(neurologist|neurology|seizure|epilepsy|migraine|parkinson|multiple\s+sclerosis|nerve\s+disorder)\b/i,
    osmSearchTags: ['neurology', 'neurologist', 'hospital', 'clinic'],
    googleSearchKeyword: 'neurologist neurology clinic',
  },
  {
    specialty: 'Orthopedic Specialist',
    keywords: /\b(bone|bones|joint|joints|knee|knees|shoulder|back\s+pain|lower\s+back|spine|neck\s+pain|fracture|sprain|arthritis|orthopedic|orthopaedic|ankle|wrist|hip\s+pain|ligament)\b/i,
    osmSearchTags: ['orthopaedics', 'orthopedics', 'physiotherapy', 'clinic', 'hospital'],
    googleSearchKeyword: 'orthopedic doctor clinic',
  },
  {
    specialty: 'ENT Specialist',
    keywords: /\b(ear|ears|earache|hearing|tinnitus|sinus|sinusitis|blocked\s+nose|nasal|tonsil|tonsils|sore\s+throat|voice\s+hoarse|ent\b|vertigo)\b/i,
    osmSearchTags: ['otolaryngology', 'ent', 'clinic', 'hospital'],
    googleSearchKeyword: 'ENT specialist clinic',
  },
  {
    specialty: 'Mental Health Professional',
    keywords: /\b(anxiety|anxious|depress|depression|panic\s+attack|stress|insomnia|mental\s+health|psychiatrist|psychologist|counseling|counselling|trauma|mood\s+swing|overwhelmed)\b/i,
    osmSearchTags: ['psychiatry', 'psychotherapy', 'mental_health', 'clinic'],
    googleSearchKeyword: 'psychiatrist mental health clinic',
  },
  {
    specialty: 'Pediatrician',
    keywords: /\b(child|baby|infant|toddler|newborn|pediatric|paediatric|vaccination\s+for\s+child)\b/i,
    osmSearchTags: ['paediatrics', 'pediatrics', 'clinic', 'hospital'],
    googleSearchKeyword: 'pediatrician child clinic',
  },
  {
    specialty: 'Gynecologist',
    keywords: /\b(pregnant|pregnancy|period|periods|menstrual|pcos|pcod|gynecolog|gynaecolog|obstetric|pelvic\s+pain)\b/i,
    osmSearchTags: ['gynaecology', 'gynecology', 'clinic', 'hospital'],
    googleSearchKeyword: 'gynecologist clinic',
  },
  {
    specialty: 'Gastroenterologist',
    keywords: /\b(stomach\s+pain|abdominal\s+pain|acidity|acid\s+reflux|gerd|ulcer|constipation|diarrhea|loose\s+motion|bloating|jaundice|liver|gastro)\b/i,
    osmSearchTags: ['gastroenterology', 'clinic', 'hospital'],
    googleSearchKeyword: 'gastroenterologist clinic',
  },
  {
    specialty: 'General Physician',
    keywords: /\b(fever|cold|cough|flu|viral|weakness|fatigue|body\s+ache|headache|general\s+physician|general\s+doctor|family\s+doctor|diabetes|sugar|checkup|check-up|thyroid|infection)\b/i,
    osmSearchTags: ['general', 'doctors', 'clinic', 'hospital'],
    googleSearchKeyword: 'general physician medical clinic',
  },
];

export const SPECIALTY_NAVIGATION_DISCLAIMER =
  'This is a preliminary navigation suggestion to help you find an appropriate clinic, not a medical diagnosis. A licensed doctor will evaluate your symptoms properly.';

export function classifyMedicalSpecialty(symptomsText: string, explicitSpecialty?: string): SpecialtyClassification {
  const cleanExplicit = (explicitSpecialty || '').trim();
  if (cleanExplicit) {
    const matchedRule = SPECIALTY_RULES.find(r =>
      r.specialty.toLowerCase().includes(cleanExplicit.toLowerCase()) ||
      cleanExplicit.toLowerCase().includes(r.specialty.toLowerCase().split(' ')[0])
    );
    if (matchedRule) {
      return {
        specialty: matchedRule.specialty,
        confidence: 'clear',
        reason: `Requested ${matchedRule.specialty} consultation`,
        disclaimer: SPECIALTY_NAVIGATION_DISCLAIMER,
        osmSearchTags: matchedRule.osmSearchTags,
        googleSearchKeyword: matchedRule.googleSearchKeyword,
      };
    }
  }

  const text = (symptomsText || '').trim();
  if (!text) {
    return {
      specialty: 'General Physician',
      confidence: 'ambiguous',
      reason: 'No specific symptoms provided yet; a General Physician is the safest starting point.',
      disclaimer: SPECIALTY_NAVIGATION_DISCLAIMER,
      osmSearchTags: ['general', 'doctors', 'clinic', 'hospital'],
      googleSearchKeyword: 'general physician medical clinic',
    };
  }

  const matches: SpecialtyRule[] = [];
  for (const rule of SPECIALTY_RULES) {
    if (rule.keywords.test(text)) {
      matches.push(rule);
    }
  }

  // If exactly one clear specialty matched (or a specialist + general terms like "fever")
  const specialistMatches = matches.filter(m => m.specialty !== 'General Physician');
  if (specialistMatches.length === 1) {
    const chosen = specialistMatches[0];
    return {
      specialty: chosen.specialty,
      confidence: 'clear',
      reason: `Symptoms align with ${chosen.specialty} care.`,
      disclaimer: SPECIALTY_NAVIGATION_DISCLAIMER,
      osmSearchTags: chosen.osmSearchTags,
      googleSearchKeyword: chosen.googleSearchKeyword,
    };
  }

  if (matches.length === 1 && matches[0].specialty === 'General Physician') {
    const chosen = matches[0];
    return {
      specialty: chosen.specialty,
      confidence: 'clear',
      reason: 'General symptoms are best evaluated first by a General Physician.',
      disclaimer: SPECIALTY_NAVIGATION_DISCLAIMER,
      osmSearchTags: chosen.osmSearchTags,
      googleSearchKeyword: chosen.googleSearchKeyword,
    };
  }

  if (specialistMatches.length > 1) {
    return {
      specialty: 'General Physician',
      confidence: 'ambiguous',
      reason: `Multiple symptom areas were mentioned (${specialistMatches.map(m => m.specialty).join(', ')}). A General Physician is recommended as a starting point to coordinate care.`,
      disclaimer: SPECIALTY_NAVIGATION_DISCLAIMER,
      osmSearchTags: ['general', 'doctors', 'clinic', 'hospital'],
      googleSearchKeyword: 'general physician medical clinic',
    };
  }

  return {
    specialty: 'General Physician',
    confidence: 'ambiguous',
    reason: 'Symptoms do not point uniquely to one narrow specialty, so starting with a General Physician is recommended.',
    disclaimer: SPECIALTY_NAVIGATION_DISCLAIMER,
    osmSearchTags: ['general', 'doctors', 'clinic', 'hospital'],
    googleSearchKeyword: 'general physician medical clinic',
  };
}
