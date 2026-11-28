export type OnboardingStep =
  | 'welcome_intro'
  | 'collect_name'
  | 'collect_email'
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
  errorMessage?: string;
}

export function getFirstLaunchAnnouncement(institutionName: string, screenReaderActive: boolean): string {
  const srHint = screenReaderActive
    ? 'I noticed your screen reader is active, so I recommend Voice-first or Low-vision mode, and you can switch anytime.'
    : 'You can choose Standard, Low-vision, or Voice-first mode, and you can switch anytime.';
  return `Welcome to ${institutionName}, your accessible banking companion. I can help you manage your finances using your voice or standard navigation. ${srHint} Would you like help setting up your account?`;
}

/**
 * Reusable step-by-step accessible registration engine.
 * Voice/text input is accepted ONLY for non-sensitive fields (name, email).
 * Passwords, OTPs, and PINs always use secure native masked input controls.
 */
export class AccessibleOnboardingEngine {
  private state: OnboardingState = {
    step: 'collect_name',
    fullName: '',
    email: '',
    emailVerified: false,
    pinConfigured: false,
    lastPrompt: "Let's create your account. Step 1 of 5: What is your full name? This is used to label your account.",
  };

  public getState(): OnboardingState {
    return { ...this.state };
  }

  public reset(): OnboardingState {
    this.state = {
      step: 'collect_name',
      fullName: '',
      email: '',
      emailVerified: false,
      pinConfigured: false,
      lastPrompt: "Let's create your account. Step 1 of 5: What is your full name? This is used to label your account.",
    };
    return this.getState();
  }

  public submitSpokenOrTypedStep(rawInput: string): OnboardingState {
    const input = rawInput.trim();
    const low = input.toLowerCase();

    if (/\b(start again|restart|begin again)\b/i.test(low)) {
      return this.reset();
    }

    if (/\b(go back|previous step|back)\b/i.test(low)) {
      if (this.state.step === 'collect_email') {
        this.state.step = 'collect_name';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Returning to Step 1. What is your full name?';
        return this.getState();
      }
      if (this.state.step === 'review_profile' || this.state.step === 'create_password') {
        this.state.step = 'collect_email';
        this.state.errorMessage = undefined;
        this.state.lastPrompt = 'Returning to Step 2. Please tell me or type your email address.';
        return this.getState();
      }
    }

    if (this.state.step === 'collect_name') {
      const cleanedName = input.replace(/^(my name is|i am|call me)\s+/i, '').trim();
      if (cleanedName.length < 2) {
        this.state.errorMessage = 'Please provide at least 2 characters for your full name.';
        this.state.lastPrompt = 'I did not catch a full name. Please say or type your name, at least 2 characters.';
        return this.getState();
      }
      this.state.fullName = cleanedName;
      this.state.errorMessage = undefined;
      this.state.step = 'collect_email';
      this.state.lastPrompt = `Thank you, ${cleanedName}. Step 2 of 5: Next, I need your email address for account recovery and sign-in.`;
      return this.getState();
    }

    if (this.state.step === 'collect_email') {
      const normalizedEmail = input
        .replace(/\s+at\s+/gi, '@')
        .replace(/\s+dot\s+/gi, '.')
        .replace(/\s+/g, '')
        .toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        this.state.errorMessage = 'That does not look like a valid email address.';
        this.state.lastPrompt = 'Please enter or spell a valid email address, such as name at example dot com.';
        return this.getState();
      }
      this.state.email = normalizedEmail;
      this.state.errorMessage = undefined;
      this.state.step = 'review_profile';
      this.state.lastPrompt = `Step 3 of 5: Please review your details. Name: ${this.state.fullName}. Email: ${this.state.email}. Say "confirm" to enter your password securely, or say "change name" or "change email".`;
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
      if (/\b(confirm|yes|continue|proceed|correct)\b/i.test(low)) {
        this.state.step = 'create_password';
        this.state.lastPrompt = 'Step 4 of 5: Enter a secure password in the masked password box. Never speak passwords aloud.';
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
    this.state.lastPrompt = 'Step 5 of 5: Create a 4-digit transaction PIN using the secure keypad. Never speak your PIN aloud.';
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
