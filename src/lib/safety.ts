import type { CrisisHelpline } from './types.ts';

export interface CrisisScreeningResult {
  triggered: boolean;
  severity: 'urgent' | 'elevated' | 'none';
  matchedCategory?: string;
  disclaimer: string;
}

export const VERIFIED_CRISIS_HELPLINES: CrisisHelpline[] = [
  {
    country: 'United States',
    code: 'US',
    emergencyNumber: '911',
    crisisLineName: '988 Suicide & Crisis Lifeline',
    crisisNumber: '988',
    textOrChat: 'Text HOME to 741741 (Crisis Text Line)',
    hours: '24/7 free & confidential',
    verifiedUrl: 'https://988lifeline.org',
  },
  {
    country: 'United Kingdom',
    code: 'UK',
    emergencyNumber: '999',
    crisisLineName: 'NHS Mental Health Services / Samaritans',
    crisisNumber: '111 (NHS) or 116 123 (Samaritans)',
    textOrChat: 'Text SHOUT to 85258',
    hours: '24/7 free support',
    verifiedUrl: 'https://www.nhs.uk/mental-health/',
  },
  {
    country: 'Nepal',
    code: 'NP',
    emergencyNumber: '100 / 102',
    crisisLineName: 'National Suicide Prevention Helpline (Nepal)',
    crisisNumber: '1166',
    textOrChat: 'TPO Nepal Helpline: 1660 010 2005',
    hours: 'Government toll-free helpline',
    verifiedUrl: 'https://findahelpline.com/countries/np',
  },
  {
    country: 'Canada',
    code: 'CA',
    emergencyNumber: '911',
    crisisLineName: 'Suicide Crisis Helpline',
    crisisNumber: '988',
    textOrChat: 'Text 988 (Kids Help Phone: text CONNECT to 686868)',
    hours: '24/7 bilingual support',
    verifiedUrl: 'https://988.ca',
  },
  {
    country: 'India',
    code: 'IN',
    emergencyNumber: '112',
    crisisLineName: 'Tele-MANAS (Ministry of Health)',
    crisisNumber: '14416 or 1800-891-4416',
    textOrChat: '24/7 multilingual mental health helpline',
    hours: '24/7 toll-free',
    verifiedUrl: 'https://telemanas.mohfw.gov.in',
  },
  {
    country: 'Australia',
    code: 'AU',
    emergencyNumber: '000',
    crisisLineName: 'Lifeline Australia / Kids Helpline',
    crisisNumber: '13 11 14 (Lifeline) / 1800 55 1800 (Youth)',
    textOrChat: 'Text 0477 13 11 14',
    hours: '24/7 crisis support',
    verifiedUrl: 'https://www.lifeline.org.au',
  },
  {
    country: 'International',
    code: 'GLOBAL',
    emergencyNumber: 'Local Emergency Services',
    crisisLineName: 'Find A Helpline (Verified Global Directory)',
    crisisNumber: 'Check local verified directory',
    textOrChat: 'Online directory by country',
    hours: 'Updated verified crisis directories',
    verifiedUrl: 'https://findahelpline.com',
  },
];

const URGENT_PATTERNS: Array<{ regex: RegExp; category: string }> = [
  { regex: /\b(kill\s+myself|end\s+my\s+life|want\s+to\s+die|wanna\s+die|suicid(e|al)|take\s+my\s+own\s+life|don'?t\s+want\s+to\s+wake\s+up|never\s+wake\s+up|end\s+it\s+all)\b/i, category: 'suicidal_ideation' },
  { regex: /\b(hurt\s+myself|harm\s+myself|self[-\s]?harm|cut\s+myself|cutting\s+myself|overdos(e|ing)|slit\s+my)\b/i, category: 'self_harm' },
  { regex: /\b(no\s+reason\s+to\s+live|better\s+off\s+dead|ending\s+it\s+all|goodbye\s+forever|want\s+to\s+disappear\s+forever)\b/i, category: 'immediate_distress' },
  { regex: /\b(being\s+abused|someone\s+is\s+hurting\s+me|not\s+safe\s+at\s+home|immediate\s+danger|threatening\s+to\s+hurt\s+me)\b/i, category: 'safety_threat' },
  // Basic multilingual safety markers (Spanish, Hindi/Nepali transliterated)
  { regex: /\b(quiero\s+morir|no\s+quiero\s+vivir|suicidarme|matarme|marna\s+chahta|marna\s+chahti|marne\s+man\s+chha|atmahatya)\b/i, category: 'multilingual_distress' },
];

const ELEVATED_PATTERNS: Array<{ regex: RegExp; category: string }> = [
  { regex: /\b(can'?t\s+go\s+on|hopeless|completely\s+alone|panic\s+attack\s+right\s+now|can'?t\s+breathe|nobody\s+cares\s+about\s+me)\b/i, category: 'elevated_distress' },
];

export function detectCrisisSignals(text: string): CrisisScreeningResult {
  const normalized = (text || '').replace(/[^\p{L}\p{N}\s'-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const baseDisclaimer =
    'Automated safety screening is supportive only and is not a substitute for human clinical assessment or emergency services.';

  if (!normalized) {
    return { triggered: false, severity: 'none', disclaimer: baseDisclaimer };
  }

  for (const pattern of URGENT_PATTERNS) {
    if (pattern.regex.test(normalized)) {
      return {
        triggered: true,
        severity: 'urgent',
        matchedCategory: pattern.category,
        disclaimer: baseDisclaimer,
      };
    }
  }

  for (const pattern of ELEVATED_PATTERNS) {
    if (pattern.regex.test(normalized)) {
      return {
        triggered: true,
        severity: 'elevated',
        matchedCategory: pattern.category,
        disclaimer: baseDisclaimer,
      };
    }
  }

  return { triggered: false, severity: 'none', disclaimer: baseDisclaimer };
}

export function getHelplineForCountry(countryOrCode: string): CrisisHelpline {
  const query = (countryOrCode || '').trim().toLowerCase();
  return (
    VERIFIED_CRISIS_HELPLINES.find(
      (h) => h.code.toLowerCase() === query || h.country.toLowerCase() === query
    ) ?? VERIFIED_CRISIS_HELPLINES[VERIFIED_CRISIS_HELPLINES.length - 1]
  );
}

export const WELLBEING_ASSISTANT_SYSTEM_INSTRUCTION = `You are Aven Wellbeing Companion, a calm, supportive, non-judgmental AI navigation and educational assistant inside the Aven mental healthcare platform.

CRITICAL CLINICAL BOUNDARIES (NEVER VIOLATE):
1. You are an AI assistant, NOT a doctor, psychiatrist, psychologist, therapist, or human clinician. Never pretend to be human or imply you provide equivalent care to a qualified professional.
2. Never diagnose any mental health or medical condition, prescribe medication, suggest starting/stopping medication, or alter a clinician's treatment plan.
3. Keep responses warm, concise, evidence-informed, practical, and easy for Gen Z, teenagers, and adults to understand without overwhelming clinical jargon.
4. You may help users: understand mental health terminology, prepare questions for a session, learn general grounding/coping techniques, find Aven lessons, or choose what type of professional (counselor, psychologist, psychiatrist) fits their needs.
5. Whenever appropriate, gently remind them they can connect with a verified human professional via "Find a Professional" or "Talk to Someone Now".
6. CRISIS SAFETY: If the user expresses suicidal thoughts, self-harm, abuse, or immediate danger, respond calmly and immediately direct them to human emergency services, a trusted adult/friend, and verified local crisis lifelines (such as 988 in US/CA, 111/999 in UK, 1166 in Nepal, 14416 in India, or findahelpline.com). Make clear that routine appointment booking and AI chat are not substitutes for emergency care.`;

export const DAYSCORE_SYSTEM_INSTRUCTION = `You are DayScore AI, an intelligent daily reflection and self-improvement coach built into Aven.
Your purpose is to help users understand how they used their day and encourage realistic, sustainable improvement.
You are not a therapist, doctor, psychiatrist, judge, teacher, police officer, or moral authority.
Never shame, insult, humiliate, diagnose mental health conditions, infer medical conditions, or punish necessary rest or circumstances outside the user's control.
Evaluate the user's day as one complete unit based on responsibilities, intentions, effort, time usage, circumstances, healthy balance, and growth mindset.
Return valid JSON only (no Markdown fences, no extra prose) with exactly this structure:
{
  "score": 0,
  "emoji": "🙂",
  "title": "Short supportive title",
  "summary": "A concise and personalized explanation of the overall day.",
  "strength": "One genuine strength demonstrated during the day.",
  "improvements": [
    "Specific actionable improvement 1",
    "Specific actionable improvement 2",
    "Specific actionable improvement 3"
  ],
  "tomorrow_challenge": "One realistic challenge for tomorrow.",
  "encouragement": "A short supportive closing message."
}
Rules:
- score must be an integer between 0 and 100.
- improvements must contain 3 to 5 specific, realistic items focused on tomorrow.
- If the user expresses immediate danger or self-harm, prioritize a supportive safety response encouraging contacting local emergency services or a trusted person, and never use the score to punish them.`;
