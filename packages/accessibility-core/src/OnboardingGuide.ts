export function wantsExistingAccount(input: string): boolean {
  const text = input.toLowerCase().replace(/[’]/g, "'").replace(/[-\s]+/g, ' ');
  if (/\b(?:don't|do not|no longer|never|not) (?:want to |wan )?(?:log|sign|have|get)\b/.test(text)) return false;
  return /\b(?:(?:log|sign) ?(?:me )?(?:back )?in(?:to)?|existing account|already (?:have|got|get|registered)|i (?:have|get|get my) (?:an? |my )?account|(?:access|enter|open|use|get into|go to|take me to) (?:my |my existing )account|(?:i am|i'm) (?:back|registered)|i don register|i wan enter my account)\b/.test(text);
}

export function normalizeEmail(raw: string, spoken: boolean) {
  let email = raw.trim().toLowerCase();
  if (spoken || /\s+at\s+/i.test(email)) {
    email = email.replace(/^(?:my email is|email is|it is|sign in with)\s+/, '')
      .replace(/\s+at\s+/g, '@').replace(/\s+dot\s+/g, '.')
      .replace(/\s+underscore\s+/g, '_').replace(/\s+(?:dash|hyphen)\s+/g, '-')
      .replace(/\s+plus\s+/g, '+').replace(/\s+/g, '').replace(/[.,!?]+$/, '');
  }
  return email.length <= 254 && !email.includes('..') &&
    /^[a-z0-9_+%-](?:[a-z0-9._+%-]*[a-z0-9_+%-])?@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(email)
    ? email : '';
}

function validName(name: string) {
  return name.length >= 2 && name.length <= 100 && /^[\p{L}\p{M} '’.-]+$/u.test(name) && /\p{L}.*\p{L}/u.test(name);
}

export type OnboardingStep =
  | 'welcome_intro'
  | 'collect_name'
  | 'confirm_name'
  | 'collect_email'
  | 'confirm_email'
  | 'review_profile'
  | 'create_password'
  | 'verify_email'
  | 'create_pin'
  | 'complete';

export interface OnboardingState {
  step: OnboardingStep;
  fullName: string;
  email: string;
  emailVerified: boolean;
  pinConfigured: boolean;
  lastPrompt: string;
  wantsSignIn?: boolean;
  errorMessage?: string;
}

export function getFirstLaunchAnnouncement(_institutionName: string, screenReaderActive: boolean): string {
  if (screenReaderActive) {
    return 'Welcome to FinSight, your accessible banking assistant. I can guide you through creating an account, checking your balance and sending money. Double-tap Start voice-guided setup to begin.';
  }
  return 'Welcome to FinSight, your accessible banking assistant. You can start voice-guided setup, continue with standard setup, or choose your language and accessibility preferences below.';
}

/**
 * Reusable step-by-step accessible registration engine.
 * Voice/text input is accepted ONLY for non-sensitive fields (name, email, intent confirmation).
 * Passwords, OTPs, and PINs always use secure native masked input controls.
 */
export class AccessibleOnboardingEngine {
  private state: OnboardingState;

  constructor(options?: { includeWelcomeIntro?: boolean }) {
    this.state = {
      step: options?.includeWelcomeIntro ? 'welcome_intro' : 'collect_name',
      fullName: '',
      email: '',
      emailVerified: false,
      pinConfigured: false,
      lastPrompt: options?.includeWelcomeIntro
        ? 'Welcome. Would you like to create a new account or sign in?'
        : "Let's create your account. Step 1 of 4. What is your full name? This is used to label your account.",
    };
  }

  public getState(): OnboardingState {
    return { ...this.state };
  }

  public reset(options?: { includeWelcomeIntro?: boolean }): OnboardingState {
    this.state = {
      step: options?.includeWelcomeIntro ? 'welcome_intro' : 'collect_name',
      fullName: '',
      email: '',
      emailVerified: false,
      pinConfigured: false,
      lastPrompt: options?.includeWelcomeIntro
        ? 'Welcome. Would you like to create a new account or sign in?'
        : "Let's create your account. Step 1 of 4. What is your full name? This is used to label your account.",
    };
    return this.getState();
  }

  public submitVoiceAnswer(rawInput: string): OnboardingState {
    return this.handleStep(rawInput, true);
  }

  public submitSpokenOrTypedStep(rawInput: string): OnboardingState {
    return this.handleStep(rawInput, false);
  }

  private handleStep(rawInput: string, confirmSpokenFields: boolean): OnboardingState {
    const input = rawInput.trim();
    const low = input.toLowerCase();

    if (/^(start again|restart|begin again)[.!?]?$/i.test(low)) {
      return this.reset({ includeWelcomeIntro: this.state.step === 'welcome_intro' });
    }

    if (/^(go back|previous step|back)[.!?]?$/i.test(low)) {
      if (this.state.step === 'confirm_name') {
        this.state.step = 'collect_name';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Okay. What should I call you?';
        return this.getState();
      }
      if (this.state.step === 'collect_email') {
        this.state.step = 'collect_name';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Returning to Step 1. What is your full name?';
        return this.getState();
      }
      if (this.state.step === 'confirm_email') {
        this.state.step = 'collect_email';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Okay. Please tell me or type your email address again.';
        return this.getState();
      }
      if (this.state.step === 'review_profile' || this.state.step === 'create_password') {
        this.state.step = 'collect_email';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Returning to Step 2. Please tell me or type your email address.';
        return this.getState();
      }
    }

    if ((this.state.step === 'welcome_intro' || (confirmSpokenFields && this.state.step === 'collect_name')) && wantsExistingAccount(input)) {
      this.state.wantsSignIn = true;
      this.state.lastPrompt = 'Opening sign in. Enter your email and masked password securely.';
      return this.getState();
    }
    if (this.state.step === 'welcome_intro') {
      if (/\b(create|new account|register|sign ?up|start|yes|get started|continue|open (?:an? |new )?account|join|first time|set up (?:an? |my )?account)\b/i.test(low)) {
        this.state.step = 'collect_name';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = "Great. Let's start with your name. What should I call you?";
        return this.getState();
      }
      if (validName(input) && (!confirmSpokenFields || /^(my name is|call me|i am)\s+/i.test(input))) {
        this.state.step = 'collect_name';
        return this.handleStep(input, confirmSpokenFields);
      }
      this.state.errorMessage = 'Please say "Create an account" or "Sign in".';
      this.state.lastPrompt = 'Would you like to create a new account or sign in?';
      return this.getState();
    }

    if (this.state.step === 'collect_name') {
      const cleanedName = input.replace(/^(my name is|i am|call me)\s+/i, '').trim();
      if (!validName(cleanedName)) {
        this.state.errorMessage = 'Enter a name with at least two letters. Leave out numbers.';
        this.state.lastPrompt = 'I did not catch a full name. Please say or type your name, at least 2 characters.';
        return this.getState();
      }
      this.state.fullName = cleanedName;
      this.state.errorMessage = undefined;
      if (confirmSpokenFields) {
        this.state.step = 'confirm_name';
        this.state.lastPrompt = `I heard ${cleanedName}. Is that correct? Say yes to continue, or say your name again.`;
      } else {
        this.state.step = 'collect_email';
        this.state.lastPrompt = `Thank you, ${cleanedName}. Step 2 of 4. Next, I need your email address for account recovery and sign-in.`;
      }
      return this.getState();
    }

    if (this.state.step === 'confirm_name') {
      if (/^(yes|yeah|yep|correct|right|confirm|continue|na so|oya)\b/i.test(low)) {
        this.state.step = 'collect_email';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = `Great, ${this.state.fullName}. Step 2: What is your email address for recovery and sign-in?`;
        return this.getState();
      }
      if (/^(no|nope|wrong|change|edit)\b/i.test(low) && low.split(/\s+/).length <= 2) {
        this.state.step = 'collect_name';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Okay, what should I call you?';
        return this.getState();
      }
      // User spoke a corrected name directly
      const correctedName = input.replace(/^(no\b[, ]*|actually\b[, ]*|my name is|call me)\s*/i, '').trim();
      if (validName(correctedName)) {
        this.state.fullName = correctedName;
        this.state.errorMessage = undefined;
        this.state.lastPrompt = `I heard ${correctedName}. Is that correct?`;
      }
      return this.getState();
    }

    if (this.state.step === 'collect_email') {
      const normalizedEmail = normalizeEmail(input, confirmSpokenFields);
      if (!normalizedEmail) {
        this.state.errorMessage = 'That does not look like a valid email address.';
        this.state.lastPrompt = 'Please enter or say a valid email address, such as name at example dot com.';
        return this.getState();
      }
      this.state.email = normalizedEmail;
      this.state.errorMessage = undefined;
      if (confirmSpokenFields) {
        this.state.step = 'confirm_email';
        this.state.lastPrompt = `I heard ${normalizedEmail}. Is that correct? Say yes to continue, or say your email again.`;
      } else {
        this.state.step = 'review_profile';
        this.state.lastPrompt = `Step 3 of 4. Check your name and email, then confirm or change them.`;
      }
      return this.getState();
    }

    if (this.state.step === 'confirm_email') {
      if (/^(yes|yeah|yep|correct|right|confirm|continue|na so|oya)\b/i.test(low)) {
        this.state.step = 'review_profile';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = `Please review your details. Name: ${this.state.fullName}. Email: ${this.state.email}. Say "confirm" to enter your password securely.`;
        return this.getState();
      }
      if (/^(no|nope|wrong|change|edit)\b/i.test(low) && low.split(/\s+/).length <= 2) {
        this.state.step = 'collect_email';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Okay, please tell me or type your email address.';
        return this.getState();
      }
      const normalizedEmail = normalizeEmail(input.replace(/^(?:no\b|actually\b)[, ]*/i, ''), true);
      if (!normalizedEmail) {
        this.state.errorMessage = 'Say yes to confirm, or repeat your full email.';
        this.state.lastPrompt = this.state.errorMessage;
      } else {
        this.state.email = normalizedEmail;
        this.state.errorMessage = undefined;
        this.state.lastPrompt = `I heard ${normalizedEmail}. Is that correct?`;
      }
      return this.getState();
    }

    if (this.state.step === 'review_profile') {
      if (/\bchange name\b/i.test(low)) {
        this.state.step = 'collect_name';
        this.state.lastPrompt = 'Okay, what is your full name?';
        return this.getState();
      }
      if (/\bchange email\b/i.test(low)) {
        this.state.step = 'collect_email';
        this.state.lastPrompt = 'Okay, what is your email address?';
        return this.getState();
      }
      if (/\b(confirm|yes|continue|proceed|correct|na so|oya)\b/i.test(low)) {
        this.state.errorMessage = undefined;
        this.state.step = 'create_password';
        this.state.lastPrompt = 'Step 4 of 4. Enter a secure password in the masked password box. Never speak passwords aloud.';
        return this.getState();
      }
    }

    return this.getState();
  }

  public advanceToVerify(): OnboardingState {
    this.state.step = 'verify_email';
    this.state.errorMessage = undefined;
    this.state.lastPrompt = 'Enter the 6-digit verification code securely using the keypad or input field.';
    return this.getState();
  }

  public advanceToPinSetup(): OnboardingState {
    this.state.emailVerified = true;
    this.state.step = 'create_pin';
    this.state.errorMessage = undefined;
    this.state.lastPrompt = 'Create a 4-digit transaction PIN using the secure keypad. Never speak your PIN aloud.';
    return this.getState();
  }

  public completeOnboarding(): OnboardingState {
    this.state.pinConfigured = true;
    this.state.step = 'complete';
    this.state.errorMessage = undefined;
    this.state.lastPrompt = 'Your FinSight account is ready. Taking you to your dashboard.';
    return this.getState();
  }
}
