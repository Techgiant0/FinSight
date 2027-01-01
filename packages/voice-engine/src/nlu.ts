import {
  nairaToKobo,
  type AccessibilityPreferences,
  type KoboAmount,
  type SupportedPrototypeLanguage,
} from '@finsight/shared-types';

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

export type NavigationScreenTarget =
  | 'home'
  | 'transactions'
  | 'settings'
  | 'accessibility'
  | 'insights'
  | 'budgets'
  | 'savings'
  | 'beneficiaries'
  | 'profile'
  | 'help'
  | 'transfer'
  | 'airtime'
  | 'bills'
  | 'notifications'
  | 'receive';

export type DeterministicIntent =
  | { type: 'cancel_or_stop' }
  | { type: 'stop_speaking' }
  | { type: 'pause_conversation' }
  | { type: 'resume_conversation' }
  | { type: 'end_conversation' }
  | { type: 'reject_or_correct' }
  | { type: 'greeting_or_smalltalk'; kind: 'greeting' | 'thanks' }
  | { type: 'follow_up_remaining_balance' }
  | { type: 'start_again' }
  | { type: 'repeat_last' }
  | { type: 'speak_slower' }
  | { type: 'switch_language'; language: 'en-NG' | 'pcm-NG' }
  | { type: 'update_preference'; patch: Partial<AccessibilityPreferences>; confirmationText: string }
  | { type: 'where_am_i' }
  | { type: 'what_can_i_do' }
  | { type: 'what_next' }
  | { type: 'read_screen' }
  | { type: 'navigate_back' }
  | { type: 'navigate_home' }
  | { type: 'navigate_screen'; target: NavigationScreenTarget }
  | { type: 'check_balance' }
  | { type: 'read_account_number' }
  | { type: 'transaction_history'; limit?: number; direction?: 'credit' | 'debit' | 'all'; query?: string; timeframe?: 'today' | 'yesterday' | 'week' | 'all' }
  | { type: 'spending_summary'; period?: 'daily' | 'weekly' | 'monthly'; category?: string; askBiggest?: boolean }
  | { type: 'savings_status' }
  | { type: 'budget_status' }
  | { type: 'hear_receipt' }
  | { type: 'update_draft_amount'; amountKobo: KoboAmount; confusableWarning?: string }
  | { type: 'update_draft_recipient'; recipientQuery: string }
  | { type: 'provide_account_details'; accountNumber?: string; bankCode?: string; bankName?: string }
  | {
      type: 'initiate_transfer';
      amountKobo?: KoboAmount;
      recipientQuery?: string;
      accountNumber?: string;
      bankCode?: string;
      bankName?: string;
      confusableWarning?: string;
    }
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

const BANK_MATCHERS: Array<{ pattern: RegExp; code: string; name: string }> = [
  { pattern: /\b(finsight|fin sight)\b/i, code: '999001', name: 'FinSight' },
  { pattern: /\b(g\s*t\s*(?:bank|b)|gee tee bank|guarant(?:y|ee) trust)\b/i, code: '058', name: 'GTBank' },
  { pattern: /\b(access bank|access)\b/i, code: '044', name: 'Access Bank' },
  { pattern: /\b(firstbank|first bank)\b/i, code: '011', name: 'FirstBank' },
  { pattern: /\b(u\s*b\s*a|you bee ay|united bank for africa)\b/i, code: '033', name: 'UBA' },
  { pattern: /\b(zenith bank|zenith)\b/i, code: '057', name: 'Zenith Bank' },
  { pattern: /\b(kuda)\b/i, code: '50211', name: 'Kuda' },
  { pattern: /\b((?:o|oh)\s*pay|o\s+p\s+a\s+y)\b/i, code: '999992', name: 'OPay' },
];

export function extractNigerianBank(text: string): { bankCode: string; bankName: string } | undefined {
  const normalized = text.replace(/[.,-]+/g, ' ').replace(/\s+/g, ' ');
  for (const m of BANK_MATCHERS) {
    if (m.pattern.test(normalized)) {
      return { bankCode: m.code, bankName: m.name };
    }
  }
  return undefined;
}

// Only interpret digit words as an account when the whole reply is a digit sequence.
export function accountDigits(text: string): string | undefined {
  const words = ['zero','one','two','three','four','five','six','seven','eight','nine'];
  // A bank and the first group of digits can arrive in the same utterance.
  const bank = BANK_MATCHERS.find(m => m.pattern.test(text));
  const numberText = bank ? text.replace(bank.pattern, '') : text;
  const parts = numberText.toLowerCase().replace(/^[\s,.-]+/, '').trim().replace(/^(?:the |their )?account(?: number)?(?: is)?\s+/, '')
    .split(/[\s,.-]+/).filter(Boolean);
  let digits = '';
  for (const part of parts) {
    if (/^\d+$/.test(part)) digits += part;
    else if (part === 'oh') digits += '0';
    else if (words.includes(part)) digits += String(words.indexOf(part));
    else return undefined;
  }
  return digits || undefined;
}

export function extractAccountNumber(text: string): string | undefined {
  const digits = accountDigits(text);
  if (digits) return digits.length === 10 ? digits : undefined;
  const match = text.match(/\b\d{10}\b/) ?? text.match(/\b(?:\d[ -]?){9}\d\b/);
  return match?.[0].replace(/\D/g, '');
}

/**
 * Parses Nigerian spoken amounts: "five K", "2.5k", "five thousand",
 * "no be five thousand, na fifteen thousand", "₦5,000", "2500 naira".
 */
export function parseSpokenNairaAmount(text: string): { amountKobo?: KoboAmount; confusableWarning?: string } {
  // Parse the replacement on its own. A malformed correction must never reuse the original amount.
  const clean = (text.toLowerCase().split(/\b(?:na|instead|make it|actually|i meant|meant)\s+/).at(-1) ?? '')
    .trim().replace(/[.!?,]+$/, '')
    .replace(/\b\d{10}\b/g, ' ').replace(/\b(?:\d[ -]?){9}\d\b/g, ' ')
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1').replace(/₦/g, ' ').trim();
  if (/(?:-\s*\d|\b(?:negative|minus|kobo|point)\b|\.\d{3}|\d,\d|(?:^|\s)\.\d)/.test(clean)) return {};
  const numeric = [...clean.matchAll(/\b(\d+(?:\.\d{1,2})?)\s*(k|thousand|million|hundred)?\b/g)];
  if (numeric.length > 1) return {};
  if (numeric[0]?.[1]) {
    if (clean.split(/[\s-]+/).some(word => Object.hasOwn(WORD_NUMBERS, word))) return {};
    const [, value, unit] = numeric[0];
    const scale = unit === 'million' ? 1_000_000 : unit === 'hundred' ? 100 : unit ? 1000 : 1;
    if (!value || value.length > 15 || value.split('.')[0]!.length > 13) return {};
    const amountKobo = nairaToKobo(value) * scale;
    if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) return {};
    return { amountKobo, confusableWarning: CONFUSABLE_PAIRS[amountKobo / 100] };
  }

  const tokens = clean.split(/[\s-]+/);
  let total = 0;
  let current = 0;
  let sawNumberWord = false;

  for (const tok of tokens) {
    if (Object.hasOwn(WORD_NUMBERS, tok)) {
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
  if (sawNumberWord && finalNaira > 0 && Number.isSafeInteger(finalNaira * 100)) {
    return {
      amountKobo: nairaToKobo(finalNaira),
      confusableWarning: CONFUSABLE_PAIRS[finalNaira],
    };
  }

  return {};
}

export function requestsNewRecipient(text: string) {
  return /\b(?:new (?:recipient|person|beneficiary|account|payee)|unsaved|not (?:saved|on my|in my)|not in (?:the |my )?beneficiaries|is not a beneficiary|haven't (?:paid|sent)|not on (?:the |my )?beneficiary list|outside (?:of )?my|some(?:one|body) (?:new|else|i (?:haven't|have not) paid|who (?:isn't|is not) saved)|never (?:paid|sent)|isn't (?:saved|in my)|no dey (?:my|for my))\b/i.test(text);
}

export function extractRecipientQuery(text: string): string | undefined {
  if (requestsNewRecipient(text)) return undefined;
  const cleaned = text.trim().replace(/[.!?,]+$/, '')
    .replace(/\b(please|abeg|now|quickly|new beneficiary|new person)\b/gi, '')
    .trim();
  // The "to" in "I want to make a transfer" introduces the action, not a payee.
  const action = /\b(?:transfer|send|pay|wire|remit|move|payment)\b/i.exec(cleaned);
  const destination = action ? cleaned.slice(action.index + action[0].length) : cleaned;
  const prepMatch = destination.match(
    /\b(?:to|give|for)\s+(?:my\s+)?([a-zA-Z][a-zA-Z\s]{1,35}?)(?:\s+(?:at|on|using|via|for|naira|abeg|with|account)\b|$)/i,
  );
  if (prepMatch?.[1]) {
    const candidate = prepMatch[1].trim();
    if (extractNigerianBank(candidate) || /^(?:a |my )?(?:person|bank|customer|contact)$/i.test(candidate)) return undefined;
    if (!/^(my account|account|balance|food|transport|airtime|this|that|confirm|someone|somebody|someone please|somebody please|a person|a friend|another person|another account|another user|a beneficiary|a new beneficiary|am|him|her)$/i.test(candidate)) {
      return candidate;
    }
  }

  // Handle direct recipient-before-amount phrasing: "Send David 5k", "Pay Bola 2000"
  const directMatch = cleaned.match(
    /\b(?:send|transfer|pay)\s+(?:my\s+)?([a-zA-Z][a-zA-Z\s]{1,28}?)\s+(?:\d|₦|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)\b)/i,
  );
  if (directMatch?.[1]) {
    const candidate = directMatch[1].trim();
    const firstTok = candidate.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (
      !(firstTok in WORD_NUMBERS) &&
      !/^(money|cash|naira|funds|airtime|something|someone|somebody|my|the|a|an|this|that|it)$/i.test(firstTok)
    ) {
      return candidate;
    }
  }

  return undefined;
}

export function detectNigerianPidgin(rawText: string): boolean {
  const low = rawText.toLowerCase();
  return /\b(abeg|wetin|how much (?:i get|remain|i don)|no be\b.+\bna\b|talk am|say am|leave am|i wan|make i|oya\b|dey\b|una\b|give (?:my|david|bola|amina))\b/i.test(
    low,
  );
}

export function parseDeterministicCommand(
  rawText: string,
  _language: SupportedPrototypeLanguage = 'en-NG',
): DeterministicIntent {
  // Ignore a greeting only if a concrete request follows it.
  const text = rawText.trim().replace(/[.!?,]+$/, '').replace(
    /^(?:(?:hello|hi|hey|good morning|good evening|good afternoon)[, ]+)?(?:fin ?sight[, ]+)?(?=(?:please|abeg|i|can you|could you|help me|send|transfer|pay|check|how much|what|who|wetin|show|tell|cancel)\b)/i,
    '',
  );
  const low = text.toLowerCase().replace(/’/g, "'");

  if (/^(stop speaking|quiet|hush|shut up|wait,? stop talking)\b/i.test(low)) {
    return { type: 'stop_speaking' };
  }
  if (/^(mute|mute mic|mute microphone|pause|pause listening|hold on)\b/i.test(low) || /\bpause conversation\b/i.test(low)) {
    return { type: 'pause_conversation' };
  }
  if (/^(unmute|resume|resume listening|continue listening)\b/i.test(low)) {
    return { type: 'resume_conversation' };
  }
  if (/^(end conversation|end chat|stop conversation|goodbye|bye|i'?m done|that'?s all|close assistant)\b/i.test(low)) {
    return { type: 'end_conversation' };
  }
  if (/^(?:wait(?:,|\s+a\s+minute)?,?\s*)?(?:just )?(?:tell me|read|show|give me)?\s*(?:only )?the last one\b/i.test(low)) {
    return { type: 'transaction_history', direction: 'all', limit: 1, timeframe: 'all' };
  }
  if (/^(?:no be that one|not that one|the other one|wrong one)\b/i.test(low)) {
    return { type: 'reject_or_correct' };
  }
  if (/^(?:hello|hi|hey|good morning|good afternoon|good evening|how far|how you dey)\b/i.test(low)) {
    return { type: 'greeting_or_smalltalk', kind: 'greeting' };
  }
  if (/^(?:thank you|thanks|appreciate you|i appreciate)\b/i.test(low)) {
    return { type: 'greeting_or_smalltalk', kind: 'thanks' };
  }
  if (/\b(?:how much (?:will|go) remain|what will my balance be|balance after)\b/i.test(low)) {
    return { type: 'follow_up_remaining_balance' };
  }
  if (
    /^(stop|cancel|abort|never mind|forget it|leave am|please cancel|abeg cancel|forget about it|cancel that|i changed my mind)\b/i.test(low) ||
    /\bcancel (?:everything|all|(?:the )?(?:transfer|transaction|action|operation))\b/i.test(low)
  ) {
    return { type: 'cancel_or_stop' };
  }
  if (/\b(start again|start over|reset draft|begin again)\b/i.test(low)) {
    return { type: 'start_again' };
  }
  if (
    /\b(repeat|say (?:that|am) again|talk am again|read (?:the )?(?:transaction )?(?:details )?again|come again|wetin you talk|what did you say)\b/i.test(
      low,
    )
  ) {
    return { type: 'repeat_last' };
  }
  if (/\b(speak slower|slow down|too fast|talk slowly|talk slow small)\b/i.test(low)) {
    return { type: 'speak_slower' };
  }
  if (/\b(speak pidgin|switch to pidgin|talk pidgin|use pidgin)\b/i.test(low)) {
    return { type: 'switch_language', language: 'pcm-NG' };
  }
  if (/\b(speak english|switch to english|talk english|use english)\b/i.test(low)) {
    return { type: 'switch_language', language: 'en-NG' };
  }
  if (/\b(turn on|enable) listening sounds\b/i.test(low)) {
    return { type: 'update_preference', patch: { listeningSoundsEnabled: true }, confirmationText: 'Listening sounds enabled.' };
  }
  if (/\b(turn off|disable) listening sounds\b/i.test(low)) {
    return { type: 'update_preference', patch: { listeningSoundsEnabled: false }, confirmationText: 'Listening sounds muted.' };
  }
  if (/\b(turn on|enable) (?:auto[- ]?listen|follow[- ]?up listening)\b/i.test(low)) {
    return { type: 'update_preference', patch: { autoContinueListening: true }, confirmationText: 'Automatic follow-up listening enabled.' };
  }
  if (/\b(turn off|disable) (?:auto[- ]?listen|follow[- ]?up listening)\b/i.test(low)) {
    return { type: 'update_preference', patch: { autoContinueListening: false }, confirmationText: 'Automatic follow-up listening turned off.' };
  }
  if (/\b(turn on|enable) (?:auto language|automatic language detection)\b/i.test(low)) {
    return { type: 'update_preference', patch: { autoDetectLanguage: true }, confirmationText: 'Automatic Nigerian English and Pidgin detection enabled.' };
  }
  if (/\b(turn off|disable) (?:auto language|automatic language detection)\b/i.test(low)) {
    return { type: 'update_preference', patch: { autoDetectLanguage: false }, confirmationText: 'Automatic language detection turned off.' };
  }
  if (/\b(turn on|enable) spoken guidance\b/i.test(low)) {
    return { type: 'update_preference', patch: { spokenGuidanceEnabled: true }, confirmationText: 'Spoken screen guidance enabled.' };
  }
  if (/\b(turn off|disable) spoken guidance\b/i.test(low)) {
    return { type: 'update_preference', patch: { spokenGuidanceEnabled: false }, confirmationText: 'Spoken screen guidance turned off.' };
  }
  if (/\b(turn on|enable) haptic/i.test(low)) {
    return { type: 'update_preference', patch: { hapticsEnabled: true }, confirmationText: 'Haptic feedback enabled.' };
  }
  if (/\b(turn off|disable) haptic/i.test(low)) {
    return { type: 'update_preference', patch: { hapticsEnabled: false }, confirmationText: 'Haptic feedback turned off.' };
  }
  if (/\b(where am i|which screen|what screen)\b/i.test(low)) {
    return { type: 'where_am_i' };
  }
  if (/\b(what should i do next|what next|wetin i go do next|help me complete this form)\b/i.test(low)) {
    return { type: 'what_next' };
  }
  if (/\b(what can i do|wetin i fit do|help me|available actions|read (?:the )?options(?: available)?|how does this work)\b/i.test(low) && !/savings goal|\b(?:send|transfer|pay|payment|check|balance|receive|airtime|wire|remit)\b/i.test(low)) {
    return { type: 'what_can_i_do' };
  }
  if (/\b(read this screen|read screen|read everything)\b/i.test(low)) {
    return { type: 'read_screen' };
  }
  if (/^(go back|back|previous screen)\b/i.test(low)) {
    return { type: 'navigate_back' };
  }
  if (/\b(take me home|go home|home screen|back to (?:the )?dashboard|take me to my account)\b/i.test(low)) {
    return { type: 'navigate_home' };
  }

  if (/\b(review (?:my )?receipt|hear (?:my )?receipt|read (?:my )?receipt|open receipt)\b/i.test(low)) {
    return { type: 'hear_receipt' };
  }

  if (/\b(make it|change (?:the )?amount|instead|meant|no be .+ na)\b/i.test(low)) {
    const parsed = parseSpokenNairaAmount(low);
    if (parsed.amountKobo) {
      return { type: 'update_draft_amount', amountKobo: parsed.amountKobo, confusableWarning: parsed.confusableWarning };
    }
  }
  if (/\bchange (?:the )?recipient\b/i.test(low)) {
    const rec = extractRecipientQuery(low) ?? '';
    return { type: 'update_draft_recipient', recipientQuery: rec };
  }

  if (
    /\b(what is my account number|read (?:my )?account number|give me my account number|wetin be my account number|share my account number|my finsight account number)\b/i.test(
      low,
    )
  ) {
    return { type: 'read_account_number' };
  }

  if (/^(yes|confirm|proceed|continue|make we continue|yes make we continue|review|go ahead|yes review|yes continue|na so|oya|yes abeg|yes do am)\b/i.test(low)) {
    return { type: 'confirm_action' };
  }

  if (
    /\b(balance|how much (?:money )?(?:do i have|i get|remain|left|dey|is in my account|have i got|do i still have)|wetin remain|remaining balance|check my account|available balance)\b/i.test(low) &&
    !/what does available balance mean/i.test(low)
  ) {
    return { type: 'check_balance' };
  }

  if (/\b(how much have i saved|my savings|savings progress|savings status)\b/i.test(low)) {
    return { type: 'savings_status' };
  }
  if (/\b(exceeding my budget|budget status|close to.+budget|how is my budget)\b/i.test(low)) {
    return { type: 'budget_status' };
  }

  if (/\bexplain this transaction\b/i.test(low)) {
    return { type: 'explain_transaction' };
  }
  if (/\bwhat does .+ mean\b/i.test(low) || /\bwhat is (?:available|ledger) balance\b/i.test(low)) {
    return { type: 'explain_term', term: text };
  }

  if (
    /\b(who send me money|who sent me money|who paid me|who credited me|did i receive money|who did i send money|recent transactions|last \d+|last five|last transaction|wetin be my last transaction|transaction history|show my transaction|open transactions|money (?:i|we) received)\b/i.test(
      low,
    )
  ) {
    const direction = /\b(sent me|send me|paid me|credited me|received|receive|incoming)\b/i.test(low)
      ? 'credit'
      : /\b(did i send|sent to)\b/i.test(low)
        ? 'debit'
        : 'all';
    const limitMatch = low.match(/\blast\s+(five|5|three|3|ten|10|one|1)\b/i);
    const limit =
      limitMatch?.[1] === 'five' || limitMatch?.[1] === '5'
        ? 5
        : limitMatch?.[1] === 'three' || limitMatch?.[1] === '3'
          ? 3
          : limitMatch?.[1] === 'ten' || limitMatch?.[1] === '10'
            ? 10
            : /\blast transaction\b/i.test(low)
              ? 1
              : undefined;
    const timeframe = /\btoday\b/i.test(low)
      ? 'today'
      : /\byesterday\b/i.test(low)
        ? 'yesterday'
        : /\bweek\b/i.test(low)
          ? 'week'
          : 'all';
    return { type: 'transaction_history', direction, limit, timeframe };
  }

  if (/\b(how much (?:did i|i don|have i) spen[td]|spending|spent on|biggest expense|highest expense|most on)\b/i.test(low)) {
    const period = /\bweek\b/i.test(low) ? 'weekly' : /\b(today|daily)\b/i.test(low) ? 'daily' : 'monthly';
    const catMatch = low.match(/\bon\s+(food|transport|bills|airtime)\b/i);
    const askBiggest = /\b(biggest|highest|most)\b/i.test(low);
    return { type: 'spending_summary', period, category: catMatch?.[1], askBiggest };
  }

  if (/\b(airtime|recharge|credit|top up)\b/i.test(low)) {
    const parsed = parseSpokenNairaAmount(low);
    const netMatch = low.match(/\b(mtn|airtel|glo|9mobile)\b/i);
    return { type: 'buy_airtime', amountKobo: parsed.amountKobo, network: netMatch?.[1]?.toUpperCase() };
  }

  // A split OPay is a bank name, not a new payment verb.
  const commandWords = low.replace(/\b(?:o|oh)[\s.,-]+pay\b/g, 'opay');
  if (/\b(?:send|transfer|pay|wire|remit|make (?:a )?payment|move (?:some |my )?(?:money|funds)|give (?:someone|somebody) money|(?:i wan|i want to|abeg) give .+ (?:naira|thousand))\b/i.test(commandWords)) {
    if (/\b(?:don't|do not|never|no wan|no need to|not ready to) (?:want to |make (?:a )?)?(?:send|transfer|pay|wire|remit|move|payment)\b/i.test(low)) {
      return { type: 'cancel_or_stop' };
    }
    const parsed = parseSpokenNairaAmount(low);
    const recipientQuery = extractRecipientQuery(text);
    const accountNumber = extractAccountNumber(text);
    const bank = extractNigerianBank(text);
    return {
      type: 'initiate_transfer',
      amountKobo: parsed.amountKobo,
      recipientQuery,
      accountNumber,
      bankCode: bank?.bankCode,
      bankName: bank?.bankName,
      confusableWarning: parsed.confusableWarning,
    };
  }

  const maybeAcc = extractAccountNumber(text);
  const maybeBank = extractNigerianBank(text);
  if (maybeAcc || maybeBank) {
    return {
      type: 'provide_account_details',
      accountNumber: maybeAcc,
      bankCode: maybeBank?.bankCode,
      bankName: maybeBank?.bankName,
    };
  }

  if (/\b(beneficiar|saved recipients)\b/i.test(low)) return { type: 'navigate_screen', target: 'beneficiaries' };
  if (/\b(accessibility|voice settings)\b/i.test(low)) return { type: 'navigate_screen', target: 'accessibility' };
  if (/\b(settings|preferences)\b/i.test(low)) return { type: 'navigate_screen', target: 'settings' };
  if (/\b(insights|analytics|spending)\b/i.test(low)) return { type: 'navigate_screen', target: 'insights' };
  if (/\bbudget/i.test(low)) return { type: 'navigate_screen', target: 'budgets' };
  if (/\bsaving/i.test(low)) return { type: 'navigate_screen', target: 'savings' };
  if (/\b(receive money|my account number)\b/i.test(low)) return { type: 'navigate_screen', target: 'receive' };
  if (/\bprofile\b/i.test(low)) return { type: 'navigate_screen', target: 'profile' };
  if (/\bnotification/i.test(low)) return { type: 'navigate_screen', target: 'notifications' };
  if (/\bhelp\b/i.test(low)) return { type: 'navigate_screen', target: 'help' };

  return { type: 'unknown', rawText: text };
}

export function getPublicFinanceTopic(utterance: string): string | undefined {
  const match =
    /^(?:(?:abeg,? )?(?:what (?:is|does)|wetin be|explain|define) )?(nuban|compound interest|inflation|deposit insurance)(?: mean)?[?.!]*$/i.exec(
      utterance.trim(),
    );
  return match?.[1]?.toLowerCase();
}

// The optional education endpoint may not present private account facts or ask for secrets.
export function isPublicExplanation(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 700 &&
    !/(?:₦|\b(?:NGN|naira|kobo|PIN|OTP|password|passcode|verification code|your balance|your transaction|your transfer|credited|debited|successful|executed|completed|sent to)\b|https?:\/\/|\d{10})/i.test(value);
}
