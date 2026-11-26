import { nairaToKobo, type KoboAmount, type SupportedPrototypeLanguage } from '@finsight/shared-types';

export interface LanguageDescriptor {
  code: 'en-NG' | 'pcm-NG' | 'yo-NG' | 'ha-NG' | 'ig-NG';
  label: string;
  supportedInPrototype: boolean;
  ttsLocale: string;
  sttLocale: string;
}

export const LANGUAGE_REGISTRY: Record<LanguageDescriptor['code'], LanguageDescriptor> = {
  'en-NG': { code: 'en-NG', label: 'Nigerian English', supportedInPrototype: true, ttsLocale: 'en-NG', sttLocale: 'en-NG' },
  'pcm-NG': { code: 'pcm-NG', label: 'Nigerian Pidgin', supportedInPrototype: true, ttsLocale: 'en-NG', sttLocale: 'en-NG' },
  'yo-NG': { code: 'yo-NG', label: 'Yoruba (Planned)', supportedInPrototype: false, ttsLocale: 'yo-NG', sttLocale: 'yo-NG' },
  'ha-NG': { code: 'ha-NG', label: 'Hausa (Planned)', supportedInPrototype: false, ttsLocale: 'ha-NG', sttLocale: 'ha-NG' },
  'ig-NG': { code: 'ig-NG', label: 'Igbo (Planned)', supportedInPrototype: false, ttsLocale: 'ig-NG', sttLocale: 'ig-NG' },
};

export type DeterministicIntent =
  | { type: 'cancel_or_stop' }
  | { type: 'repeat_last' }
  | { type: 'speak_slower' }
  | { type: 'where_am_i' }
  | { type: 'what_can_i_do' }
  | { type: 'read_screen' }
  | { type: 'navigate_back' }
  | { type: 'navigate_home' }
  | { type: 'navigate_screen'; target: 'transactions' | 'settings' | 'accessibility' | 'insights' | 'budgets' | 'savings' | 'profile' | 'help' | 'transfer' | 'airtime' | 'bills' | 'notifications' }
  | { type: 'check_balance' }
  | { type: 'transaction_history'; limit?: number; direction?: 'credit' | 'debit' | 'all'; query?: string }
  | { type: 'spending_summary'; period?: 'daily' | 'weekly' | 'monthly'; category?: string }
  | { type: 'update_draft_amount'; amountKobo: KoboAmount; confusableWarning?: string }
  | { type: 'update_draft_recipient'; recipientQuery: string }
  | { type: 'initiate_transfer'; amountKobo?: KoboAmount; recipientQuery?: string; bankQuery?: string; confusableWarning?: string }
  | { type: 'buy_airtime'; amountKobo?: KoboAmount; network?: string }
  | { type: 'explain_transaction' }
  | { type: 'explain_term'; term: string }
  | { type: 'confirm_action' }
  | { type: 'unknown'; rawText: string };

const WORD_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const CONFUSABLE_PAIRS: Record<number, string> = {
  13000: 'thirteen thousand naira (13,000, not 30,000)',
  30000: 'thirty thousand naira (30,000, not 13,000)',
  14000: 'fourteen thousand naira (14,000, not 40,000)',
  40000: 'forty thousand naira (40,000, not 14,000)',
  15000: 'fifteen thousand naira (15,000, not 50,000)',
  50000: 'fifty thousand naira (50,000, not 15,000)',
  16000: 'sixteen thousand naira (16,000, not 60,000)',
  60000: 'sixty thousand naira (60,000, not 16,000)',
  17000: 'seventeen thousand naira (17,000, not 70,000)',
  70000: 'seventy thousand naira (70,000, not 17,000)',
  18000: 'eighteen thousand naira (18,000, not 80,000)',
  80000: 'eighty thousand naira (80,000, not 18,000)',
  19000: 'nineteen thousand naira (19,000, not 90,000)',
  90000: 'ninety thousand naira (90,000, not 19,000)',
};

/**
 * Parses Nigerian spoken amounts: "five K", "2.5k", "five thousand",
 * "seventy five thousand five hundred", "₦5,000", "2500 naira".
 */
export function parseSpokenNairaAmount(text: string): { amountKobo?: KoboAmount; confusableWarning?: string } {
  const clean = text.toLowerCase().replace(/[,₦]/g, ' ').replace(/\s+/g, ' ').trim();

  // Pattern 1: numeric with optional k/thousand suffix e.g. "5k", "2.5 k", "5000", "2500 naira"
  const numKMatch = clean.match(/\b(\d+(?:\.\d{1,2})?)\s*k\b/i);
  if (numKMatch?.[1]) {
    const nairaVal = Number(numKMatch[1]) * 1000;
    if (Number.isFinite(nairaVal) && nairaVal > 0) {
      return {
        amountKobo: nairaToKobo(nairaVal),
        confusableWarning: CONFUSABLE_PAIRS[Math.round(nairaVal)],
      };
    }
  }

  const numThousandMatch = clean.match(/\b(\d+(?:\.\d{1,2})?)\s*thousand\b/i);
  if (numThousandMatch?.[1]) {
    const nairaVal = Number(numThousandMatch[1]) * 1000;
    if (Number.isFinite(nairaVal) && nairaVal > 0) {
      return {
        amountKobo: nairaToKobo(nairaVal),
        confusableWarning: CONFUSABLE_PAIRS[Math.round(nairaVal)],
      };
    }
  }

  const plainNumMatch = clean.match(/\b(\d+(?:\.\d{1,2})?)\s*(?:naira|ngn)?\b/);
  if (plainNumMatch?.[1] && Number(plainNumMatch[1]) > 0) {
    const nairaVal = Number(plainNumMatch[1]);
    return {
      amountKobo: nairaToKobo(plainNumMatch[1]),
      confusableWarning: CONFUSABLE_PAIRS[Math.round(nairaVal)],
    };
  }

  // Pattern 2: English word numbers + "k" / "thousand" / "hundred" / "million"
  const tokens = clean.split(/[\s-]+/);
  let total = 0;
  let current = 0;
  let sawNumberWord = false;

  for (const tok of tokens) {
    if (tok in WORD_NUMBERS) {
      current += WORD_NUMBERS[tok] ?? 0;
      sawNumberWord = true;
    } else if (tok === 'hundred' && sawNumberWord) {
      current = (current === 0 ? 1 : current) * 100;
    } else if ((tok === 'thousand' || tok === 'k') && sawNumberWord) {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
    } else if (tok === 'million' && sawNumberWord) {
      total += (current === 0 ? 1 : current) * 1_000_000;
      current = 0;
    }
  }

  const finalNaira = total + current;
  if (sawNumberWord && finalNaira > 0) {
    return {
      amountKobo: nairaToKobo(finalNaira),
      confusableWarning: CONFUSABLE_PAIRS[finalNaira],
    };
  }

  return {};
}

export function extractRecipientQuery(text: string): string | undefined {
  const cleaned = text
    .replace(/\b(please|abeg|now|quickly)\b/gi, '')
    .trim();
  const match = cleaned.match(/\b(?:to|give|for)\s+(?:my\s+)?([a-zA-Z][a-zA-Z\s]{1,35}?)(?:\s+(?:at|using|via|for|naira|abeg)\b|$)/i);
  if (!match?.[1]) return undefined;
  const candidate = match[1].trim();
  // Reject words that are clearly amounts or pronouns
  if (/^(my account|account|balance|food|transport|airtime|this|that|confirm)$/i.test(candidate)) {
    return undefined;
  }
  return candidate;
}

/**
 * Fast, deterministic NLU for Nigerian English & Nigerian Pidgin commands.
 * Runs locally with zero network latency or AI cost.
 */
export function parseDeterministicCommand(
  rawText: string,
  _language: SupportedPrototypeLanguage = 'en-NG',
): DeterministicIntent {
  const text = rawText.trim();
  const low = text.toLowerCase();

  // 1. Immediate safety & voice control commands
  if (/^(stop|cancel|abort|never mind|forget it|leave am)\b/i.test(low) || /\bcancel (?:the )?(?:transfer|transaction|action)\b/i.test(low)) {
    return { type: 'cancel_or_stop' };
  }
  if (/\b(repeat|say that again|read (?:the )?(?:transaction )?again|come again)\b/i.test(low)) {
    return { type: 'repeat_last' };
  }
  if (/\b(speak slower|slow down|too fast|talk slowly)\b/i.test(low)) {
    return { type: 'speak_slower' };
  }
  if (/\b(where am i|which screen|what screen)\b/i.test(low)) {
    return { type: 'where_am_i' };
  }
  if (/\b(what can i do|help me|available actions|how does this work)\b/i.test(low)) {
    return { type: 'what_can_i_do' };
  }
  if (/\b(read this screen|read screen|read everything)\b/i.test(low)) {
    return { type: 'read_screen' };
  }
  if (/^(go back|back|previous screen)\b/i.test(low)) {
    return { type: 'navigate_back' };
  }
  if (/\b(take me home|go home|home screen|dashboard)\b/i.test(low)) {
    return { type: 'navigate_home' };
  }

  // 2. Draft modification commands
  if (/\b(make it|change (?:the )?amount|instead)\b/i.test(low)) {
    const parsed = parseSpokenNairaAmount(low);
    if (parsed.amountKobo) {
      return { type: 'update_draft_amount', amountKobo: parsed.amountKobo, confusableWarning: parsed.confusableWarning };
    }
  }
  if (/\bchange (?:the )?recipient\b/i.test(low)) {
    const rec = extractRecipientQuery(low) ?? '';
    return { type: 'update_draft_recipient', recipientQuery: rec };
  }

  // 3. Explicit confirmation
  if (/^(yes|confirm|proceed|review|go ahead|yes review)\b/i.test(low)) {
    return { type: 'confirm_action' };
  }

  // 4. Balance enquiry (Nigerian English + Pidgin)
  if (
    /\b(balance|how much (?:money )?(?:do i have|remain|left|dey)|wetin remain|check my account|available balance)\b/i.test(low) &&
    !/what does available balance mean/i.test(low)
  ) {
    return { type: 'check_balance' };
  }

  // 5. Explain transaction or financial term
  if (/\bexplain this transaction\b/i.test(low)) {
    return { type: 'explain_transaction' };
  }
  if (/\bwhat does .+ mean\b/i.test(low) || /\bwhat is (?:available|ledger) balance\b/i.test(low)) {
    return { type: 'explain_term', term: text };
  }

  // 6. Transaction history (including "Who send me money yesterday?")
  if (/\b(who send me money|who sent me money|recent transactions|last \d+|last five|transaction history|open transactions|show my transactions|money (?:i|we) received)\b/i.test(low)) {
    const direction = /\b(sent me|send me|received|receive|incoming)\b/i.test(low) ? 'credit' : 'all';
    const limitMatch = low.match(/\blast\s+(five|5|three|3|ten|10)\b/i);
    const limit = limitMatch?.[1] === 'five' || limitMatch?.[1] === '5' ? 5 : limitMatch?.[1] === 'three' || limitMatch?.[1] === '3' ? 3 : undefined;
    return { type: 'transaction_history', direction, limit };
  }

  // 7. Spending summary (Nigerian English + Pidgin)
  if (/\b(how much (?:did i|i don|have i) spen[td]|spending|spent on)\b/i.test(low)) {
    const period = /\bweek\b/i.test(low) ? 'weekly' : /\b(today|daily)\b/i.test(low) ? 'daily' : 'monthly';
    const catMatch = low.match(/\bon\s+(food|transport|bills|airtime)\b/i);
    return { type: 'spending_summary', period, category: catMatch?.[1] };
  }

  // 8. Airtime
  if (/\b(airtime|recharge|credit|top up)\b/i.test(low)) {
    const parsed = parseSpokenNairaAmount(low);
    const netMatch = low.match(/\b(mtn|airtel|glo|9mobile)\b/i);
    return { type: 'buy_airtime', amountKobo: parsed.amountKobo, network: netMatch?.[1]?.toUpperCase() };
  }

  // 9. Transfer initiation (Nigerian English + Pidgin)
  if (/\b(send|transfer|pay)\b/i.test(low)) {
    const parsed = parseSpokenNairaAmount(low);
    const recipientQuery = extractRecipientQuery(text);
    return {
      type: 'initiate_transfer',
      amountKobo: parsed.amountKobo,
      recipientQuery,
      confusableWarning: parsed.confusableWarning,
    };
  }

  // 10. Screen navigation
  if (/\b(settings|preferences)\b/i.test(low)) {
    return { type: 'navigate_screen', target: /\baccessibility\b/i.test(low) ? 'accessibility' : 'settings' };
  }
  if (/\b(insights|analytics|spending)\b/i.test(low)) return { type: 'navigate_screen', target: 'insights' };
  if (/\bbudget/i.test(low)) return { type: 'navigate_screen', target: 'budgets' };
  if (/\bsaving/i.test(low)) return { type: 'navigate_screen', target: 'savings' };
  if (/\bprofile\b/i.test(low)) return { type: 'navigate_screen', target: 'profile' };
  if (/\bnotification/i.test(low)) return { type: 'navigate_screen', target: 'notifications' };
  if (/\bhelp\b/i.test(low)) return { type: 'navigate_screen', target: 'help' };

  return { type: 'unknown', rawText: text };
}

