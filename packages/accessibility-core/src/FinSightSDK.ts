import type {
  BankingAdapter,
  BankingCapability,
  Beneficiary,
  Transaction,
  TransferPreview,
} from '@finsight/banking-contracts';
import {
  type AccessibilityPreferences,
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  FinSightError,
  type KoboAmount,
  formatNaira,
  koboToSpokenNaira,
} from '@finsight/shared-types';
import {
  type AIToolCall,
  type AnalyticsProvider,
  AnnouncementCoordinator,
  type HapticsProvider,
  type LLMProvider,
  type STTProvider,
  type TTSProvider,
  type VoiceState,
  VoiceStateMachine,
  parseDeterministicCommand,
} from '@finsight/voice-engine';

export const FINSIGHT_SDK_VERSION = '1.0.0-alpha.1';

export interface ScreenContext {
  screenId: string;
  title: string;
  summary: string;
  availableActions: string[];
  selectedTransaction?: Transaction;
}

export interface NavigationBridge {
  navigate(screenTarget: string, params?: Record<string, string>): void;
  goBack(): void;
  goHome(): void;
}

export interface FinSightSDKConfig {
  bankingAdapter: BankingAdapter;
  ttsProvider: TTSProvider;
  sttProvider?: STTProvider;
  llmProvider?: LLMProvider;
  hapticsProvider?: HapticsProvider;
  analyticsProvider?: AnalyticsProvider;
  navigation?: NavigationBridge;
  initialPreferences?: Partial<AccessibilityPreferences>;
  screenReaderAnnounceFn?: (text: string) => void;
}

export type FinSightSDKEvent =
  | { type: 'voice_state_changed'; state: VoiceState }
  | { type: 'assistant_reply'; replyText: string; isFallback: boolean; providerLabel: string; latencyMs: number }
  | { type: 'transfer_review_ready'; preview: TransferPreview }
  | { type: 'preferences_updated'; preferences: AccessibilityPreferences }
  | { type: 'error'; error: FinSightError };

interface PendingTransferDraft {
  beneficiary?: Beneficiary;
  candidateMatches?: Beneficiary[];
  amountKobo?: KoboAmount;
  narration?: string;
  preview?: TransferPreview;
}

export interface AssistantTurnResult {
  replyText: string;
  voiceState: VoiceState;
  isFallback: boolean;
  providerLabel: string;
  latencyMs: number;
  preview?: TransferPreview;
  clarificationOptions?: Beneficiary[];
  transactions?: Transaction[];
}

const FINANCIAL_TERMS: Record<string, string> = {
  'available balance':
    'Available balance is the money you can spend or send right now. Ledger balance includes pending amounts that have not yet cleared.',
  'ledger balance':
    'Ledger balance is your total recorded account balance before pending holds are subtracted.',
  'nuban':
    'NUBAN stands for Nigeria Uniform Bank Account Number, the standard 10-digit account number used across Nigerian banks.',
  'idempotency':
    'Idempotency protects you from accidental double charges if you tap confirm twice or your network drops.',
};

export class FinSightSDK {
  public readonly version = FINSIGHT_SDK_VERSION;
  public readonly banking: BankingAdapter;
  public readonly voiceStateMachine = new VoiceStateMachine();
  public readonly coordinator: AnnouncementCoordinator;

  private preferences: AccessibilityPreferences;
  private stt?: STTProvider;
  private llm?: LLMProvider;
  private analytics?: AnalyticsProvider;
  private navigation?: NavigationBridge;
  private screenContext: ScreenContext = {
    screenId: 'home',
    title: 'Home Dashboard',
    summary: 'View your account balance, recent activity, and quick actions.',
    availableActions: ['Check balance', 'Send money', 'Receive money', 'Open transactions', 'Talk to FinSight'],
  };
  private listeners = new Set<(event: FinSightSDKEvent) => void>();
  private recentTurns: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  private draft: PendingTransferDraft | null = null;
  private lastReply = '';

  private constructor(config: FinSightSDKConfig) {
    if (!config.bankingAdapter) {
      throw new FinSightError({ code: 'INVALID_INPUT', message: 'bankingAdapter is required to initialise FinSightSDK' });
    }
    this.banking = config.bankingAdapter;
    this.stt = config.sttProvider;
    this.llm = config.llmProvider;
    this.analytics = config.analyticsProvider;
    this.navigation = config.navigation;
    this.preferences = { ...DEFAULT_ACCESSIBILITY_PREFERENCES, ...config.initialPreferences };
    this.coordinator = new AnnouncementCoordinator({
      tts: config.ttsProvider,
      haptics: config.hapticsProvider,
      preferences: this.preferences,
      screenReaderAnnounceFn: config.screenReaderAnnounceFn,
    });
    this.voiceStateMachine.subscribe((state) => {
      this.emit({ type: 'voice_state_changed', state });
    });
  }

  public static init(config: FinSightSDKConfig): FinSightSDK {
    return new FinSightSDK(config);
  }

  public subscribe(listener: (event: FinSightSDKEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: FinSightSDKEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  public getPreferences(): AccessibilityPreferences {
    return { ...this.preferences };
  }

  public updatePreferences(patch: Partial<AccessibilityPreferences>): AccessibilityPreferences {
    this.preferences = { ...this.preferences, ...patch };
    this.coordinator.updatePreferences(this.preferences);
    this.emit({ type: 'preferences_updated', preferences: this.getPreferences() });
    return this.getPreferences();
  }

  public registerScreenContext(context: ScreenContext): void {
    this.screenContext = context;
  }

  public getScreenContext(): ScreenContext {
    return this.screenContext;
  }

  public getSupportedCapabilities(): BankingCapability[] {
    return (Object.keys(this.banking.capabilities) as BankingCapability[]).filter(
      (cap) => this.banking.capabilities[cap],
    );
  }

  private assertCapability(capability: BankingCapability, friendlyAction: string): void {
    if (!this.banking.capabilities[capability]) {
      throw new FinSightError({
        code: 'CAPABILITY_UNSUPPORTED',
        message: `${this.banking.institutionName} does not support capability "${capability}"`,
        userMessage: `${this.banking.institutionName} does not support ${friendlyAction} in this integration.`,
      });
    }
  }

  public async stopSpeaking(): Promise<void> {
    await this.coordinator.stopAllSpeech();
    if (this.voiceStateMachine.getState() === 'speaking') {
      this.voiceStateMachine.transition('idle');
    }
  }

  public async startVoiceListening(
    onPartial?: (text: string) => void,
    onResult?: (res: AssistantTurnResult) => void,
  ): Promise<void> {
    if (!this.stt) {
      throw new FinSightError({
        code: 'SPEECH_RECOGNITION_FAILED',
        message: 'No STTProvider configured',
        userMessage: 'Voice recognition is unavailable on this device. Please type your request below.',
      });
    }
    await this.stopSpeaking();
    const granted = await this.stt.requestPermission();
    if (!granted) {
      this.voiceStateMachine.transition('error');
      throw new FinSightError({
        code: 'SPEECH_PERMISSION_DENIED',
        message: 'Microphone permission denied',
        userMessage: 'Microphone permission is needed for voice commands. You can still type your request.',
      });
    }

    await this.coordinator.triggerHaptic('listening_start');
    this.voiceStateMachine.transition('listening');

    await this.stt.startListening(this.preferences.preferredLanguage, {
      onPartialResult: onPartial,
      onFinalResult: async (transcript) => {
        const result = await this.processUserUtterance(transcript);
        onResult?.(result);
      },
      onError: (msg, code) => {
        this.voiceStateMachine.transition('error');
        const err = new FinSightError({
          code: code === 'PERMISSION_DENIED' ? 'SPEECH_PERMISSION_DENIED' : 'SPEECH_RECOGNITION_FAILED',
          message: msg,
          userMessage: 'I did not catch that clearly. Try again or type your request.',
        });
        this.emit({ type: 'error', error: err });
      },
    });
  }

  public async stopVoiceListening(): Promise<void> {
    await this.stt?.stopListening();
  }

  public async cancelCurrentInteraction(): Promise<void> {
    await this.stt?.abort();
    await this.coordinator.stopAllSpeech();
    if (this.draft?.preview && this.banking.invalidateConfirmation) {
      await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
    }
    this.draft = null;
    this.voiceStateMachine.transition('cancelled');
  }

  public async processUserUtterance(
    utterance: string,
    options?: { speakReply?: boolean },
  ): Promise<AssistantTurnResult> {
    const startMs = Date.now();
    const trimmed = utterance.trim();
    if (!trimmed) {
      this.voiceStateMachine.transition('idle');
      return {
        replyText: 'Tell me what you would like to do, or ask "What can I do here?"',
        voiceState: 'idle',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        latencyMs: Date.now() - startMs,
      };
    }

    await this.coordinator.stopAllSpeech();
    this.voiceStateMachine.transition('processing');

    try {
      // 1. Handle active clarification pick (e.g. user picks "David Adeyemi" or "1")
      if (this.draft?.candidateMatches && this.draft.candidateMatches.length > 1) {
        const picked = this.matchClarificationChoice(trimmed, this.draft.candidateMatches);
        if (picked) {
          this.draft = {
            ...this.draft,
            beneficiary: picked,
            candidateMatches: undefined,
          };
          return await this.advanceTransferDraft(startMs, options?.speakReply ?? true);
        }
      }

      // 2. Handle active draft missing amount (e.g. user replies "Five thousand")
      if (this.draft?.beneficiary && !this.draft.amountKobo) {
        const parsed = parseDeterministicCommand(`send ${trimmed}`);
        if (parsed.type === 'initiate_transfer' && parsed.amountKobo) {
          this.draft.amountKobo = parsed.amountKobo;
          return await this.advanceTransferDraft(startMs, options?.speakReply ?? true);
        }
      }

      // 3. Deterministic Nigerian English & Pidgin NLU (zero AI cost / works offline)
      const intent = parseDeterministicCommand(trimmed, this.preferences.preferredLanguage);
      if (intent.type !== 'unknown') {
        return await this.handleDeterministicIntent(intent, trimmed, startMs, options?.speakReply ?? true);
      }

      // 4. Optional LLMProvider (e.g., Gemini Edge Function) with strict schema validation
      if (this.llm && (await this.llm.isAvailable())) {
        const llmRes = await this.llm.interpret({
          utterance: trimmed,
          language: this.preferences.preferredLanguage,
          currentScreenId: this.screenContext.screenId,
          currentScreenTitle: this.screenContext.title,
          availableScreenActions: this.screenContext.availableActions,
          supportedCapabilities: this.getSupportedCapabilities(),
          recentTurns: this.recentTurns.slice(-4),
          pendingDraft: this.draft?.beneficiary
            ? {
                recipientName: this.draft.beneficiary.name,
                bankName: this.draft.beneficiary.bankName,
                amountNaira: this.draft.amountKobo ? formatNaira(this.draft.amountKobo) : undefined,
              }
            : undefined,
        });
        return await this.handleValidatedLLMTools(llmRes, trimmed, startMs, options?.speakReply ?? true);
      }

      // 5. Explicit scripted fallback when AI service is unavailable
      const fallbackText =
        'Scripted assistant fallback is active (live AI unavailable). You can ask for your balance, say "Send 2,500 naira to Amina", check recent transactions, or ask "What can I do here?".';
      return await this.finishTurn({
        utterance: trimmed,
        replyText: fallbackText,
        nextState: 'completed',
        isFallback: true,
        providerLabel: 'Scripted Offline Fallback',
        startMs,
        speakReply: options?.speakReply ?? true,
      });
    } catch (err) {
      const fErr =
        err instanceof FinSightError
          ? err
          : new FinSightError({
              code: 'INTERNAL_ERROR',
              message: err instanceof Error ? err.message : 'Assistant error',
              userMessage: 'Something went wrong while handling that request. Please try again.',
            });
      await this.coordinator.triggerHaptic('error');
      this.voiceStateMachine.transition('error');
      this.emit({ type: 'error', error: fErr });
      return {
        replyText: fErr.userMessage,
        voiceState: 'error',
        isFallback: true,
        providerLabel: 'Error Recovery',
        latencyMs: Date.now() - startMs,
      };
    }
  }

  private async handleDeterministicIntent(
    intent: Exclude<ReturnType<typeof parseDeterministicCommand>, { type: 'unknown' }>,
    utterance: string,
    startMs: number,
    speakReply: boolean,
  ): Promise<AssistantTurnResult> {
    switch (intent.type) {
      case 'cancel_or_stop': {
        await this.cancelCurrentInteraction();
        return await this.finishTurn({
          utterance,
          replyText: 'Action cancelled. You are still in control.',
          nextState: 'cancelled',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'repeat_last': {
        const text = this.lastReply || this.screenContext.summary;
        return await this.finishTurn({
          utterance,
          replyText: text,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'speak_slower': {
        const nextRate = Math.max(0.65, Number((this.preferences.speechRate - 0.15).toFixed(2)));
        this.updatePreferences({ speechRate: nextRate });
        return await this.finishTurn({
          utterance,
          replyText: `I will speak slower now. Speech speed set to ${Math.round(nextRate * 100)} percent.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'where_am_i': {
        return await this.finishTurn({
          utterance,
          replyText: `You are on ${this.screenContext.title}. ${this.screenContext.summary}`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'what_can_i_do': {
        return await this.finishTurn({
          utterance,
          replyText: `On ${this.screenContext.title}, you can: ${this.screenContext.availableActions.join(', ')}.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'read_screen': {
        return await this.finishTurn({
          utterance,
          replyText: `${this.screenContext.title}. ${this.screenContext.summary}. Available actions: ${this.screenContext.availableActions.join(', ')}.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'navigate_back': {
        this.navigation?.goBack();
        return await this.finishTurn({
          utterance,
          replyText: 'Going back to the previous screen.',
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'navigate_home': {
        this.navigation?.goHome();
        return await this.finishTurn({
          utterance,
          replyText: 'Taking you to the home dashboard.',
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'navigate_screen': {
        if (intent.target === 'budgets') this.assertCapability('budgeting', 'budgeting');
        if (intent.target === 'insights') this.assertCapability('insights', 'spending insights');
        if (intent.target === 'airtime') this.assertCapability('airtime', 'airtime purchases');
        if (intent.target === 'bills') this.assertCapability('bill_payment', 'bill payments');
        this.navigation?.navigate(intent.target);
        return await this.finishTurn({
          utterance,
          replyText: `Opening ${intent.target}.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'check_balance': {
        this.assertCapability('balance_enquiry', 'balance enquiries');
        const accounts = await this.banking.getAccounts();
        const primary = accounts[0];
        if (!primary) {
          throw new FinSightError({ code: 'NOT_FOUND', message: 'No account available' });
        }
        const bal = await this.banking.getBalance(primary.id);
        const reply = `Your available balance is ${koboToSpokenNaira(bal.availableBalanceKobo)} (${formatNaira(bal.availableBalanceKobo)}).`;
        return await this.finishTurn({
          utterance,
          replyText: reply,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
          containsSensitiveInfo: false, // User explicitly asked for balance
        });
      }
      case 'transaction_history': {
        this.assertCapability('transaction_history', 'transaction history');
        const txs = await this.banking.getTransactions({
          direction: intent.direction ?? 'all',
          limit: intent.limit ?? 5,
        });
        if (txs.length === 0) {
          return await this.finishTurn({
            utterance,
            replyText: 'I found no matching transactions in your recent history.',
            nextState: 'completed',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        const summaryLines = txs.slice(0, 3).map(
          (t) => `${t.direction === 'credit' ? 'Received' : 'Sent'} ${formatNaira(t.amountKobo)} ${t.direction === 'credit' ? 'from' : 'to'} ${t.counterpartyName}`,
        );
        return await this.finishTurn({
          utterance,
          replyText: `Here are your latest transactions: ${summaryLines.join('. ')}.`,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
          transactions: txs,
        });
      }
      case 'spending_summary': {
        this.assertCapability('insights', 'spending summaries');
        if (!this.banking.getSpendingSummary) {
          throw new FinSightError({ code: 'CAPABILITY_UNSUPPORTED', message: 'Spending summary unavailable' });
        }
        const summary = await this.banking.getSpendingSummary(intent.period ?? 'monthly');
        return await this.finishTurn({
          utterance,
          replyText: summary.narrativeSummary,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'explain_transaction': {
        const tx = this.screenContext.selectedTransaction ?? (await this.banking.getTransactions({ limit: 1 }))[0];
        if (!tx) {
          return await this.finishTurn({
            utterance,
            replyText: 'There is no transaction selected to explain yet.',
            nextState: 'completed',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        const verb = tx.direction === 'credit' ? 'received from' : 'sent to';
        const reply = `This transaction is ${formatNaira(tx.amountKobo)} ${verb} ${tx.counterpartyName} for ${tx.narration}. Its status is ${tx.state} with reference ${tx.reference}.`;
        return await this.finishTurn({
          utterance,
          replyText: reply,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'explain_term': {
        const low = intent.term.toLowerCase();
        const key = Object.keys(FINANCIAL_TERMS).find((k) => low.includes(k));
        const explanation =
          (key ? FINANCIAL_TERMS[key] : undefined) ??
          'Available balance is what you can spend immediately, while saved beneficiaries are trusted recipients you have stored.';
        return await this.finishTurn({
          utterance,
          replyText: explanation,
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'buy_airtime': {
        this.assertCapability('airtime', 'airtime purchases');
        this.navigation?.navigate('airtime', {
          amountKobo: intent.amountKobo ? String(intent.amountKobo) : '',
          network: intent.network ?? '',
        });
        return await this.finishTurn({
          utterance,
          replyText: 'Opening airtime purchase. Choose your network, phone number, and amount to review.',
          nextState: 'completed',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
      case 'update_draft_amount': {
        this.assertCapability('transfer', 'money transfers');
        if (!this.draft) {
          return await this.finishTurn({
            utterance,
            replyText: 'There is no active transfer draft to update. Say who you want to send money to.',
            nextState: 'awaiting_clarification',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        if (this.draft.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        this.draft.preview = undefined;
        this.draft.amountKobo = intent.amountKobo;
        return await this.advanceTransferDraft(startMs, speakReply, intent.confusableWarning);
      }
      case 'update_draft_recipient': {
        this.assertCapability('transfer', 'money transfers');
        if (this.draft?.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        this.draft = { amountKobo: this.draft?.amountKobo };
        return await this.resolveRecipientIntoDraft(intent.recipientQuery, startMs, speakReply);
      }
      case 'initiate_transfer': {
        this.assertCapability('transfer', 'money transfers');
        if (this.draft?.preview && this.banking.invalidateConfirmation) {
          await this.banking.invalidateConfirmation(this.draft.preview.confirmationSessionId);
        }
        this.draft = {
          amountKobo: intent.amountKobo,
        };
        if (!intent.recipientQuery) {
          return await this.finishTurn({
            utterance,
            replyText: 'Who would you like to send money to?',
            nextState: 'awaiting_clarification',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
          });
        }
        return await this.resolveRecipientIntoDraft(
          intent.recipientQuery,
          startMs,
          speakReply,
          intent.confusableWarning,
        );
      }
      case 'confirm_action': {
        if (this.draft?.preview) {
          this.emit({ type: 'transfer_review_ready', preview: this.draft.preview });
          return await this.finishTurn({
            utterance,
            replyText: `Opening your secure transfer review for ${formatNaira(this.draft.preview.amountKobo)} to ${this.draft.preview.recipientName}. Authenticate with your PIN to finish.`,
            nextState: 'awaiting_confirmation',
            isFallback: false,
            providerLabel: 'Deterministic Core',
            startMs,
            speakReply,
            preview: this.draft.preview,
          });
        }
        return await this.finishTurn({
          utterance,
          replyText: 'There is nothing waiting for confirmation right now.',
          nextState: 'idle',
          isFallback: false,
          providerLabel: 'Deterministic Core',
          startMs,
          speakReply,
        });
      }
    }
  }

  private async resolveRecipientIntoDraft(
    query: string,
    startMs: number,
    speakReply: boolean,
    confusableWarning?: string,
  ): Promise<AssistantTurnResult> {
    const beneficiaries = await this.banking.getBeneficiaries();
    const q = query.trim().toLowerCase();
    const matches = beneficiaries.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        (b.alias?.toLowerCase().includes(q) ?? false),
    );

    if (matches.length === 0) {
      this.draft = { ...this.draft, candidateMatches: undefined, beneficiary: undefined };
      this.navigation?.navigate('transfer');
      return await this.finishTurn({
        utterance: query,
        replyText: `I could not find a saved beneficiary named "${query}". Opening the transfer screen so you can select a bank and enter their account number.`,
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }

    if (matches.length > 1) {
      this.draft = { ...this.draft, candidateMatches: matches };
      const optionsText = matches
        .map((m, idx) => `${idx + 1}: ${m.name} at ${m.bankName}`)
        .join(', or ');
      return await this.finishTurn({
        utterance: query,
        replyText: `I found ${matches.length} saved beneficiaries matching "${query}": ${optionsText}. Which one would you like to pay?`,
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
        clarificationOptions: matches,
      });
    }

    this.draft = { ...this.draft, beneficiary: matches[0], candidateMatches: undefined };
    return await this.advanceTransferDraft(startMs, speakReply, confusableWarning);
  }

  private async advanceTransferDraft(
    startMs: number,
    speakReply: boolean,
    confusableWarning?: string,
  ): Promise<AssistantTurnResult> {
    const ben = this.draft?.beneficiary;
    if (!ben) {
      return await this.finishTurn({
        utterance: '',
        replyText: 'Who would you like to send money to?',
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }

    if (!this.draft?.amountKobo) {
      return await this.finishTurn({
        utterance: '',
        replyText: `How much would you like to send to ${ben.name} at ${ben.bankName}?`,
        nextState: 'awaiting_clarification',
        isFallback: false,
        providerLabel: 'Deterministic Core',
        startMs,
        speakReply,
      });
    }

    const accounts = await this.banking.getAccounts();
    const sender = accounts[0];
    if (!sender) {
      throw new FinSightError({ code: 'NOT_FOUND', message: 'No sender account found' });
    }

    const preview = await this.banking.prepareTransfer({
      senderAccountId: sender.id,
      recipientAccountNumber: ben.accountNumber,
      recipientBankCode: ben.bankCode,
      recipientName: ben.name,
      amountKobo: this.draft.amountKobo,
      narration: this.draft.narration ?? 'Transfer',
    });

    this.draft.preview = preview;
    this.emit({ type: 'transfer_review_ready', preview });
    await this.coordinator.triggerHaptic('confirmation');

    const confusableNotice = confusableWarning ? ` Please verify the amount: ${confusableWarning}.` : '';
    const warningText =
      preview.warnings.length > 0 ? ` Safety notice: ${preview.warnings[0]?.message}` : '';

    const replyText =
      `Review transfer: ${koboToSpokenNaira(preview.amountKobo)} (${formatNaira(preview.amountKobo)}) to ${preview.recipientName} at ${preview.recipientBankName}. ` +
      `Fee is ${koboToSpokenNaira(preview.feeKobo)}. Total debit is ${formatNaira(preview.totalDebitKobo)}.${confusableNotice}${warningText} ` +
      `Say "confirm" to enter your PIN, "make it" followed by a new amount, or "cancel".`;

    return await this.finishTurn({
      utterance: '',
      replyText,
      nextState: 'awaiting_confirmation',
      isFallback: false,
      providerLabel: 'Deterministic Core',
      startMs,
      speakReply,
      preview,
    });
  }

  private matchClarificationChoice(utterance: string, candidates: Beneficiary[]): Beneficiary | undefined {
    const low = utterance.toLowerCase();
    if (/\b(first|1|one)\b/.test(low) && candidates[0]) return candidates[0];
    if (/\b(second|2|two)\b/.test(low) && candidates[1]) return candidates[1];
    return candidates.find(
      (c) =>
        low.includes(c.name.toLowerCase()) ||
        low.includes(c.bankName.toLowerCase()) ||
        (c.alias ? low.includes(c.alias.toLowerCase()) : false),
    );
  }

  private async handleValidatedLLMTools(
    llmRes: { replyText: string; toolCalls: AIToolCall[]; isFallback: boolean; providerLabel: string },
    utterance: string,
    startMs: number,
    speakReply: boolean,
  ): Promise<AssistantTurnResult> {
    // Execute at most validated read/draft tools — NEVER direct execution
    for (const tool of llmRes.toolCalls) {
      if (tool.name === 'getAccountBalance') {
        return await this.handleDeterministicIntent({ type: 'check_balance' }, utterance, startMs, speakReply);
      }
      if (tool.name === 'getTransactionHistory') {
        return await this.handleDeterministicIntent(
          { type: 'transaction_history', limit: Number(tool.args.limit) || 5 },
          utterance,
          startMs,
          speakReply,
        );
      }
      if (tool.name === 'prepareTransfer') {
        const amountNaira = Number(tool.args.amountNaira);
        const recipientQuery = typeof tool.args.recipientName === 'string' ? tool.args.recipientName : undefined;
        if (Number.isFinite(amountNaira) && amountNaira > 0 && recipientQuery) {
          return await this.handleDeterministicIntent(
            {
              type: 'initiate_transfer',
              amountKobo: Math.round(amountNaira * 100),
              recipientQuery,
            },
            utterance,
            startMs,
            speakReply,
          );
        }
      }
      if (tool.name === 'navigateToScreen' && typeof tool.args.screen === 'string') {
        this.navigation?.navigate(tool.args.screen);
      }
    }

    return await this.finishTurn({
      utterance,
      replyText: llmRes.replyText,
      nextState: 'completed',
      isFallback: llmRes.isFallback,
      providerLabel: llmRes.providerLabel,
      startMs,
      speakReply,
    });
  }

  private async finishTurn(params: {
    utterance: string;
    replyText: string;
    nextState: VoiceState;
    isFallback: boolean;
    providerLabel: string;
    startMs: number;
    speakReply: boolean;
    containsSensitiveInfo?: boolean;
    preview?: TransferPreview;
    clarificationOptions?: Beneficiary[];
    transactions?: Transaction[];
  }): Promise<AssistantTurnResult> {
    this.lastReply = params.replyText;
    if (params.utterance) {
      this.recentTurns.push({ role: 'user', text: params.utterance });
    }
    this.recentTurns.push({ role: 'assistant', text: params.replyText });
    if (this.recentTurns.length > 8) {
      this.recentTurns = this.recentTurns.slice(-8);
    }

    const latencyMs = Date.now() - params.startMs;
    this.voiceStateMachine.transition(params.nextState);
    this.emit({
      type: 'assistant_reply',
      replyText: params.replyText,
      isFallback: params.isFallback,
      providerLabel: params.providerLabel,
      latencyMs,
    });
    this.analytics?.track('assistant_turn', {
      state: params.nextState,
      isFallback: params.isFallback,
      latencyMs,
    });

    if (params.speakReply) {
      await this.coordinator.announce({
        text: params.replyText,
        priority: 'interrupt',
        containsSensitiveInfo: params.containsSensitiveInfo ?? false,
      });
    }

    return {
      replyText: params.replyText,
      voiceState: params.nextState,
      isFallback: params.isFallback,
      providerLabel: params.providerLabel,
      latencyMs,
      preview: params.preview,
      clarificationOptions: params.clarificationOptions,
      transactions: params.transactions,
    };
  }
}

