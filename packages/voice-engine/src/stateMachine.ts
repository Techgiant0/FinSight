import type { VoiceState } from './providers.ts';

export interface VoiceDiagnosticEntry {
  timestampIso: string;
  state: VoiceState;
  event: string;
  providerId?: string;
  detail?: string;
  latencyMs?: number;
}

const MAX_DIAGNOSTIC_ENTRIES = 40;

const REDACT_DIAG_PATTERNS: Array<[RegExp, string]> = [
  [/\bpin\s*(?:is|:)?\s*\d{4}\b/gi, '[REDACTED_PIN]'],
  [/\b\d{10}\b/g, '[REDACTED_ACCOUNT]'],
  [/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]'],
];

function sanitizeDetail(detail?: string): string | undefined {
  if (!detail) return undefined;
  let cleaned = detail;
  for (const [pattern, replacement] of REDACT_DIAG_PATTERNS) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  return cleaned.slice(0, 200);
}

export const ACTIVE_LISTENING_STATES: ReadonlySet<VoiceState> = new Set([
  'requesting_permission',
  'initializing',
  'listening',
  'speech_detected',
]);

export const BUSY_PIPELINE_STATES: ReadonlySet<VoiceState> = new Set([
  'requesting_permission',
  'initializing',
  'listening',
  'speech_detected',
  'transcribing',
  'processing',
]);

/**
 * Explicit centralised voice interaction state machine with timeout protection,
 * duplicate-session blocking, pause/resume support, and sanitized diagnostics.
 */
export class VoiceStateMachine {
  private state: VoiceState = 'idle';
  private listeners = new Set<(state: VoiceState) => void>();
  private diagListeners = new Set<(entries: VoiceDiagnosticEntry[]) => void>();
  private diagnostics: VoiceDiagnosticEntry[] = [];
  private activeTimer: ReturnType<typeof setTimeout> | undefined;
  private activeSessionId = 0;

  public getState(): VoiceState {
    return this.state;
  }

  public getSessionId(): number {
    return this.activeSessionId;
  }

  public beginSession(): number {
    this.clearTimeoutWatchdog();
    this.activeSessionId += 1;
    return this.activeSessionId;
  }

  public isBusy(): boolean {
    return BUSY_PIPELINE_STATES.has(this.state);
  }

  public isActivelyCapturing(): boolean {
    return ACTIVE_LISTENING_STATES.has(this.state);
  }

  public subscribe(listener: (state: VoiceState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeDiagnostics(listener: (entries: VoiceDiagnosticEntry[]) => void): () => void {
    this.diagListeners.add(listener);
    return () => {
      this.diagListeners.delete(listener);
    };
  }

  public transition(next: VoiceState, meta?: { providerId?: string; event?: string; detail?: string; latencyMs?: number }): void {
    if (this.state !== next) {
      this.state = next;
      for (const listener of this.listeners) {
        listener(next);
      }
    }
    this.recordDiagnostic({
      state: next,
      event: meta?.event ?? `state:${next}`,
      providerId: meta?.providerId,
      detail: meta?.detail,
      latencyMs: meta?.latencyMs,
    });
  }

  public recordDiagnostic(entry: Omit<VoiceDiagnosticEntry, 'timestampIso'>): void {
    const safe: VoiceDiagnosticEntry = {
      timestampIso: new Date().toISOString(),
      state: entry.state,
      event: entry.event,
      providerId: entry.providerId,
      detail: sanitizeDetail(entry.detail),
      latencyMs: entry.latencyMs,
    };
    this.diagnostics = [safe, ...this.diagnostics].slice(0, MAX_DIAGNOSTIC_ENTRIES);
    for (const listener of this.diagListeners) {
      listener(this.diagnostics);
    }
  }

  public getDiagnostics(): VoiceDiagnosticEntry[] {
    return [...this.diagnostics];
  }

  public clearDiagnostics(): void {
    this.diagnostics = [];
    for (const listener of this.diagListeners) {
      listener([]);
    }
  }

  public setTimeoutWatchdog(timeoutMs: number, expectedSessionId: number, onTimeout: () => void): void {
    this.clearTimeoutWatchdog();
    this.activeTimer = setTimeout(() => {
      if (this.activeSessionId === expectedSessionId) {
        this.recordDiagnostic({
          state: this.state,
          event: 'timeout_watchdog',
          detail: `State "${this.state}" exceeded ${timeoutMs}ms timeout; recovering cleanly.`,
        });
        onTimeout();
      }
    }, timeoutMs);
    if (typeof (this.activeTimer as { unref?: () => void }).unref === 'function') {
      (this.activeTimer as { unref: () => void }).unref();
    }
  }

  public clearTimeoutWatchdog(): void {
    if (this.activeTimer) {
      clearTimeout(this.activeTimer);
      this.activeTimer = undefined;
    }
  }
}
