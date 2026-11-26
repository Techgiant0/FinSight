import type { KoboAmount } from '@finsight/shared-types';

export interface ConfirmationDetails {
  senderAccountId: string;
  recipientName: string;
  recipientAccountNumber: string;
  recipientBankCode: string;
  amountKobo: KoboAmount;
  feeKobo: KoboAmount;
  totalDebitKobo: KoboAmount;
  narration: string;
}

/**
 * Computes a deterministic canonical fingerprint (FNV-1a 64-bit hex) binding all
 * critical transaction parameters so any edit invalidates prior confirmation.
 */
export function computeConfirmationSnapshotHash(details: ConfirmationDetails): string {
  const canonical = [
    details.senderAccountId.trim(),
    details.recipientName.trim().toLowerCase(),
    details.recipientAccountNumber.trim(),
    details.recipientBankCode.trim().toUpperCase(),
    String(details.amountKobo),
    String(details.feeKobo),
    String(details.totalDebitKobo),
    details.narration.trim(),
  ].join('|');

  let h1 = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < canonical.length; i += 1) {
    h1 ^= BigInt(canonical.charCodeAt(i));
    h1 = (h1 * prime) & mask;
  }
  return `snap_${h1.toString(16).padStart(16, '0')}`;
}

