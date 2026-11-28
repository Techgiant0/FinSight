import type { SupportedPrototypeLanguage } from '@finsight/shared-types';

export interface PronunciationRule {
  pattern: RegExp;
  replacement: string | ((match: string, ...groups: string[]) => string);
  description: string;
  languages?: SupportedPrototypeLanguage[];
}

/**
 * Nigerian English & Pidgin pronunciation dictionary for TTS normalization.
 * Prevents standard TTS voices from saying "naira sign", "point zero zero",
 * or misreading Nigerian banking acronyms and Pidgin terms.
 */
export const NIGERIAN_PRONUNCIATION_DICTIONARY: PronunciationRule[] = [
  {
    pattern: /₦\s*([0-9][0-9,]*)\.00\b/g,
    replacement: '$1 naira',
    description: 'Normalize whole-naira currency amounts without trailing .00',
  },
  {
    pattern: /₦\s*([0-9][0-9,]*)\.(\d{2})\b/g,
    replacement: '$1 naira and $2 kobo',
    description: 'Normalize fractional naira & kobo amounts into spoken words',
  },
  {
    pattern: /₦\s*([0-9][0-9,]*)\b/g,
    replacement: '$1 naira',
    description: 'Replace bare ₦ currency symbol with "naira"',
  },
  {
    pattern: /\bNGN\s*([0-9][0-9,]*)\b/gi,
    replacement: '$1 naira',
    description: 'Normalize NGN prefix to "naira"',
  },
  {
    pattern: /\bGTBank\b/gi,
    replacement: 'G T Bank',
    description: 'Pronounce Guaranty Trust Bank clearly',
  },
  {
    pattern: /\bOPay\b/gi,
    replacement: 'O-Pay',
    description: 'Pronounce OPay cleanly as two clear syllables',
  },
  {
    pattern: /\bUBA\b/g,
    replacement: 'U B A',
    description: 'Spell United Bank for Africa letters cleanly',
  },
  {
    pattern: /\bNIBSS\b/g,
    replacement: 'Nibs',
    description: 'Pronounce Nigeria Inter-Bank Settlement System acronym naturally',
  },
  {
    pattern: /\bNUBAN\b/g,
    replacement: 'new-bahn',
    description: 'Phonetic Nigerian Uniform Bank Account Number pronunciation',
  },
  {
    pattern: /\bNIP\b/g,
    replacement: 'N I P instant payment',
    description: 'Expand NIBSS Instant Payment clearly',
  },
  {
    pattern: /\bEKEDC\b/g,
    replacement: 'Eko Electricity',
    description: 'Expand Eko Electricity Distribution Company',
  },
  {
    pattern: /\bIKEDC\b/g,
    replacement: 'Ikeja Electricity',
    description: 'Expand Ikeja Electricity Distribution Company',
  },
  {
    pattern: /\bAEDC\b/g,
    replacement: 'Abuja Electricity',
    description: 'Expand Abuja Electricity Distribution Company',
  },
  {
    pattern: /\bIBEDC\b/g,
    replacement: 'Ibadan Electricity',
    description: 'Expand Ibadan Electricity Distribution Company',
  },
  {
    pattern: /\bBVN\b/g,
    replacement: 'B V N',
    description: 'Spell Bank Verification Number letters clearly',
  },
  {
    pattern: /\bOTP\b/g,
    replacement: 'O T P',
    description: 'Spell One-Time Password letters clearly',
  },
  {
    pattern: /\bDISCOs?\b/g,
    replacement: 'electricity provider',
    description: 'Clarify Nigerian electricity distribution term',
  },
  // Nigerian Pidgin phonetic smoothing for standard English TTS voices
  {
    pattern: /\babeg\b/gi,
    replacement: 'ah-beg',
    description: 'Pidgin polite request cue',
    languages: ['pcm-NG', 'en-NG'],
  },
  {
    pattern: /\bwetin\b/gi,
    replacement: 'weh-tin',
    description: 'Pidgin question word ("what")',
    languages: ['pcm-NG', 'en-NG'],
  },
  {
    pattern: /\bdey\b/gi,
    replacement: 'day',
    description: 'Pidgin existential verb ("is/are")',
    languages: ['pcm-NG'],
  },
  {
    pattern: /\buna\b/gi,
    replacement: 'oo-na',
    description: 'Pidgin plural pronoun',
    languages: ['pcm-NG'],
  },
];

export function formatSpeechForNigerianLocale(
  text: string,
  language: SupportedPrototypeLanguage = 'en-NG',
): string {
  let spoken = text;
  for (const rule of NIGERIAN_PRONUNCIATION_DICTIONARY) {
    if (rule.languages && !rule.languages.includes(language)) {
      continue;
    }
    if (typeof rule.replacement === 'string') {
      spoken = spoken.replace(rule.pattern, rule.replacement);
    } else {
      spoken = spoken.replace(rule.pattern, rule.replacement);
    }
  }
  return spoken.replace(/\s+/g, ' ').trim();
}
