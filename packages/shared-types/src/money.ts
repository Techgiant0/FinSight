/**
 * Exact integer-kobo monetary helpers (100 kobo = 1 NGN).
 * Never use floating-point arithmetic for ledger or balance calculations.
 */

export type KoboAmount = number;

export const KOBO_PER_NAIRA = 100;

/**
 * Safely converts a PostgreSQL BIGINT (often serialized as string) or integer
 * into a validated safe integer kobo amount without silent precision loss.
 */
export function parseBigIntKobo(value: string | number | bigint): KoboAmount {
  if (typeof value === 'bigint') {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new RangeError(`Kobo BIGINT ${value.toString()} exceeds JS safe integer range`);
    }
    return Number(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      throw new TypeError(`Invalid integer kobo string: "${value}"`);
    }
    return parseBigIntKobo(BigInt(trimmed));
  }
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`Kobo number must be a safe integer, received: ${value}`);
  }
  return value;
}

/**
 * Converts a user-entered Naira string or number (e.g. "5000.50") into integer kobo.
 * Parses string decimals directly without float multiplication inaccuracies.
 */
export function nairaToKobo(input: string | number): KoboAmount {
  const raw = typeof input === 'number' ? input.toFixed(2) : input.replace(/[₦,\s]/g, '').trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new TypeError(`Invalid naira amount: "${input}"`);
  }
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [nairaPart = '0', koboPart = ''] = unsigned.split('.');
  const paddedKobo = (koboPart + '00').slice(0, 2);
  const total = BigInt(nairaPart) * 100n + BigInt(paddedKobo);
  return parseBigIntKobo(negative ? -total : total);
}

export function koboToNairaString(kobo: KoboAmount): string {
  const safe = parseBigIntKobo(kobo);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const naira = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${naira}.${String(rem).padStart(2, '0')}`;
}

export function formatNaira(kobo: KoboAmount, options?: { showKobo?: boolean }): string {
  const safe = parseBigIntKobo(kobo);
  const showKobo = options?.showKobo ?? true;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const naira = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedNaira = naira.toLocaleString('en-NG');
  if (!showKobo && rem === 0) {
    return `${sign}₦${formattedNaira}`;
  }
  return `${sign}₦${formattedNaira}.${String(rem).padStart(2, '0')}`;
}

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion'];

function underThousandToWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} hundred`);
  }
  if (rest > 0) {
    if (rest < 20) {
      parts.push(ONES[rest] ?? '');
    } else {
      const ten = Math.floor(rest / 10);
      const one = rest % 10;
      parts.push(one > 0 ? `${TENS[ten]}-${ONES[one]}` : (TENS[ten] ?? ''));
    }
  }
  return parts.join(' ');
}

export function integerToWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new RangeError(`integerToWords expects non-negative safe integer, got ${n}`);
  }
  if (n === 0) return 'zero';
  const groups: string[] = [];
  let remaining = n;
  let scaleIdx = 0;
  while (remaining > 0) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const words = underThousandToWords(chunk);
      const scale = SCALES[scaleIdx];
      groups.unshift(scale ? `${words} ${scale}` : words);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }
  return groups.join(', ');
}

/**
 * Converts integer kobo into natural spoken Nigerian English, e.g.:
 * 7550000 -> "seventy-five thousand, five hundred naira"
 * 501000  -> "five thousand, ten naira"
 */
export function koboToSpokenNaira(kobo: KoboAmount): string {
  const safe = parseBigIntKobo(kobo);
  if (safe < 0) {
    return `minus ${koboToSpokenNaira(-safe)}`;
  }
  const naira = Math.floor(safe / 100);
  const rem = safe % 100;
  const nairaPhrase = `${integerToWords(naira)} naira`;
  if (rem === 0) {
    return nairaPhrase;
  }
  return `${nairaPhrase} and ${integerToWords(rem)} kobo`;
}

