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
    pattern: /\bMTN\b/gi,
    replacement: 'M T N',
    description: 'Ensure MTN is spoken as M T N, never mountain',
  },
  {
    pattern: /\bGlo\b/g,
    replacement: 'Glow',
    description: 'Pronounce Glo telecom clearly',
  },
  {
    pattern: /\bAirtel\b/gi,
    replacement: 'Air-tell',
    description: 'Pronounce Airtel clearly',
  },
  {
    pattern: /\b9mobile\b/gi,
    replacement: 'Nine-mobile',
    description: 'Pronounce 9mobile clearly',
  },
  {
    pattern: /\bFinSight\b/gi,
    replacement: 'Fine-sight',
    description: 'Pronounce FinSight clearly across Android voices',
  },
  {
    pattern: /\bFirstBank\b/gi,
    replacement: 'First Bank',
    description: 'Separate First Bank cleanly for TTS',
  },
  {
    pattern: /\bKuda\b/gi,
    replacement: 'Koo-dah',
    description: 'Pronounce Kuda naturally',
  },
  {
    pattern: /\bOPay\b/gi,
    replacement: 'O-Pay',
    description: 'Pronounce OPay cleanly as two clear syllables',
  },
  {
    pattern: /\bPalmPay\b/gi,
    replacement: 'Palm-Pay',
    description: 'Pronounce PalmPay clearly as two syllables',
  },
  {
    pattern: /\bMoniepoint\b/gi,
    replacement: 'Monie-point',
    description: 'Pronounce Moniepoint clearly',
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
    pattern: /\bNIN\b/g,
    replacement: 'N I N',
    description: 'Spell National Identification Number letters clearly',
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
  // 10-digit NUBAN account numbers read cleanly digit-by-digit in groups
  {
    pattern: /\b(\d)(\d)(\d)(\d)(\d)(\d)(\d)(\d)(\d)(\d)\b/g,
    replacement: '$1 $2 $3, $4 $5 $6, $7 $8 $9 $10',
    description: 'Read 10-digit NUBAN account numbers digit-by-digit instead of billions',
  },
  // Common Nigerian names & cities for intelligible synthesis even on fallback TTS engines
  {
    pattern: /\bAdeyemi\b/gi,
    replacement: 'Ah-deh-yeh-mee',
    description: 'Pronounce Adeyemi clearly',
  },
  {
    pattern: /\bOkafor\b/gi,
    replacement: 'Oh-kah-for',
    description: 'Pronounce Okafor clearly',
  },
  {
    pattern: /\bOgunleye\b/gi,
    replacement: 'Oh-goon-leh-yeh',
    description: 'Pronounce Ogunleye clearly',
  },
  {
    pattern: /\bChinedu\b/gi,
    replacement: 'Chee-neh-doo',
    description: 'Pronounce Chinedu clearly',
  },
  {
    pattern: /\bChioma\b/gi,
    replacement: 'Chee-oh-mah',
    description: 'Pronounce Chioma clearly',
  },
  {
    pattern: /\bAmina\b/gi,
    replacement: 'Ah-mee-nah',
    description: 'Pronounce Amina clearly',
  },
  {
    pattern: /\bBola\b/gi,
    replacement: 'Boh-lah',
    description: 'Pronounce Bola clearly',
  },
  {
    pattern: /\bTunde\b/gi,
    replacement: 'Toon-deh',
    description: 'Pronounce Tunde clearly',
  },
  {
    pattern: /\bNgozi\b/gi,
    replacement: 'N-goh-zee',
    description: 'Pronounce Ngozi clearly',
  },
  {
    pattern: /\bEmeka\b/gi,
    replacement: 'Eh-meh-kah',
    description: 'Pronounce Emeka clearly',
  },
  {
    pattern: /\bChukwuemeka\b/gi,
    replacement: 'Choo-koo-eh-meh-kah',
    description: 'Pronounce Chukwuemeka clearly',
  },
  {
    pattern: /\bLekki\b/gi,
    replacement: 'Leh-kee',
    description: 'Pronounce Lekki clearly',
  },
  {
    pattern: /\bIkeja\b/gi,
    replacement: 'Ee-keh-jah',
    description: 'Pronounce Ikeja clearly',
  },
  {
    pattern: /\bAbuja\b/gi,
    replacement: 'Ah-boo-jah',
    description: 'Pronounce Abuja clearly',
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
    pattern: /\bmake\s+i\b/gi,
    replacement: 'mayk I',
    description: 'Pidgin natural clause ("let me")',
    languages: ['pcm-NG'],
  },
  {
    pattern: /\boya\b/gi,
    replacement: 'oh-yah',
    description: 'Pidgin ready/go-ahead cue',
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
  {
    pattern: /\bno\s+wahala\b/gi,
    replacement: 'no wah-hah-lah',
    description: 'Natural Pidgin reassurance phrasing',
    languages: ['pcm-NG', 'en-NG'],
  },
  {
    pattern: /\bcomot\b/gi,
    replacement: 'koh-moht',
    description: 'Pidgin verb for debit/leave',
    languages: ['pcm-NG'],
  },
  {
    pattern: /\bhow\s+far\b/gi,
    replacement: 'how far',
    description: 'Preserve friendly Nigerian greeting intonation',
    languages: ['pcm-NG', 'en-NG'],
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
    spoken = spoken.replace(rule.pattern, rule.replacement as never);
  }
  return spoken.replace(/\s+—\s+/g, ', ').replace(/\s+/g, ' ').trim();
}
