import type { VoiceState } from './providers.ts';

export class VoiceStateMachine {
  private state: VoiceState = 'idle';
  private listeners = new Set<(state: VoiceState) => void>();

  public getState(): VoiceState {
    return this.state;
  }

  public subscribe(listener: (state: VoiceState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public transition(next: VoiceState): void {
    this.state = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }
}

