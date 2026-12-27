import React, { useEffect, useId, useRef, useState } from 'react';
import { RELEASE_CONFIG } from './releaseConfig.ts';

interface AppPreviewItem {
  src: string;
  title: string;
  caption: string;
  alt: string;
}

const FEATURED_PREVIEWS: AppPreviewItem[] = [
  {
    src: '/screenshots/welcome.png',
    title: 'Voice-guided first launch',
    caption: 'Create an account with guided or manual setup, sign in, or explore the offline demo.',
    alt: 'FinSight welcome screen showing Voice-guided setup, Continue with standard setup, and language selector.',
  },
  {
    src: '/screenshots/assistant.png',
    title: 'Voice assistant',
    caption: 'Speak or tap Nigerian English and Pidgin requests to check activity or start a demo transfer.',
    alt: 'FinSight conversational assistant with listening orb, sample Pidgin phrases, and Start voice conversation button.',
  },
  {
    src: '/screenshots/transfer-receipt-zero.png',
    title: 'FinSight zero-fee receipt',
    caption: 'Completed FinSight demo transfer of ₦5,000.00 with a ₦0.00 fee and updated ₦123,450.00 balance.',
    alt: 'FinSight transfer confirmation screen showing ₦5,000.00 sent to David Adeyemi via FinSight with a ₦0.00 fee and new balance of ₦123,450.00.',
  },
];

const MORE_PREVIEWS: AppPreviewItem[] = [
  {
    src: '/screenshots/dashboard-dark.png',
    title: 'Ocean Rhythm dark mode',
    caption: 'High-contrast charcoal and turquoise display for light-sensitive and low-vision users.',
    alt: 'FinSight home screen in dark mode showing turquoise buttons and ₦123,440.00 simulated balance on a charcoal background.',
  },
  {
    src: '/screenshots/accessibility.png',
    title: 'Accessibility preferences',
    caption: 'Switch between Standard, Low-vision and Voice-first modes, larger text, high contrast and spoken privacy.',
    alt: 'FinSight accessibility preferences screen showing interaction modes and toggle switches.',
  },
  {
    src: '/screenshots/insights.png',
    title: 'Spending overview and budgets',
    caption: 'Hear or read monthly simulated spending breakdowns across Food, Transport and Bills.',
    alt: 'FinSight spending overview screen showing ₦47,800.00 total monthly demo spending and category bars.',
  },
  {
    src: '/screenshots/transfer-banks.png',
    title: 'Simulated bank selection',
    caption: 'Choose FinSight for ₦0.00 fee demo transfers or select from simulated commercial bank fixtures.',
    alt: 'FinSight bank selection screen listing saved beneficiaries, FinSight with zero fee, and simulated Nigerian banks.',
  },
  {
    src: '/screenshots/transfer-receipt.png',
    title: 'Simulated GTBank receipt (₦10 fee example)',
    caption: 'Separate simulated commercial-bank example showing a ₦5,000.00 GTBank transfer with a ₦10.00 demo fee.',
    alt: 'FinSight simulated GTBank receipt showing ₦5,000.00 sent to Amina Yusuf with a ₦10.00 fee.',
  },
];

interface VoiceExample {
  task: string;
  phrase: string;
  result: string;
}

const VOICE_EXAMPLES: Record<'english' | 'pidgin', { label: string; langCode: string; items: VoiceExample[] }> = {
  english: {
    label: 'Nigerian English',
    langCode: 'en-NG',
    items: [
      {
        task: 'Checking a balance',
        phrase: '“What’s my balance?”',
        result: 'Reads your current simulated balance aloud in Naira, subject to your spoken privacy setting.',
      },
      {
        task: 'Asking for help',
        phrase: '“What can I do here?”',
        result: 'Explains the actions available on the screen currently in focus.',
      },
      {
        task: 'Starting a demo transfer',
        phrase: '“Send five thousand naira to David.”',
        result: 'If several saved recipients are named David, choose the right person before reviewing the amount and fee.',
      },
    ],
  },
  pidgin: {
    label: 'Nigerian Pidgin',
    langCode: 'pcm',
    items: [
      {
        task: 'Checking a balance',
        phrase: '“Abeg, how much I get?”',
        result: 'Replies in Nigerian Pidgin with your simulated demo balance.',
      },
      {
        task: 'Asking for help',
        phrase: '“Wetin I fit do here?”',
        result: 'Asks for help with the actions on the current screen. Some instructions are in English.',
      },
      {
        task: 'Starting a demo transfer',
        phrase: '“Abeg send five thousand give David.”',
        result: 'Choose the right David. Say “No be five thousand, na two thousand” to change the amount before review.',
      },
    ],
  },
};

export function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [langTab, setLangTab] = useState<'english' | 'pidgin'>('english');
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const langGroupId = useId();
  const activeVoiceSet = VOICE_EXAMPLES[langTab];

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        menuToggleRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="container nav-inner">
          <a href="#top" className="brand-link" aria-label="FinSight home">
            <img src="/icon.png" alt="" className="brand-mark" width={34} height={34} />
            <span className="brand-name">FinSight</span>
          </a>

          <nav className="nav-links" aria-label="Primary">
            <a href="#how-it-works">How it works</a>
            <a href="#accessibility">Accessibility</a>
            <a href="#showcase">App previews</a>
          </nav>

          <div className="nav-actions">
            <a href="#download" className="btn btn-primary nav-cta-desktop">
              Download for Android
            </a>
            <a href="#download" className="btn btn-primary nav-cta-mobile" aria-label="Download FinSight for Android">
              Download
            </a>
            <button
              ref={menuToggleRef}
              type="button"
              className="menu-toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              {mobileMenuOpen ? (
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              ) : (
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              )}
              <span className="menu-toggle-text">{mobileMenuOpen ? 'Close' : 'Menu'}</span>
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav id="mobile-nav-drawer" className="mobile-drawer" aria-label="Mobile menu">
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>
              How it works
            </a>
            <a href="#accessibility" onClick={() => setMobileMenuOpen(false)}>
              Accessibility
            </a>
            <a href="#showcase" onClick={() => setMobileMenuOpen(false)}>
              App previews
            </a>
            <a href="#download" onClick={() => setMobileMenuOpen(false)}>
              Download for Android
            </a>
          </nav>
        ) : null}
      </header>

      <main id="main-content" tabIndex={-1}>
        {/* Hero */}
        <section id="top" className="hero">
          <div className="container hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">Android demo</span>
              <h1>Banking beyond sight.</h1>
              <p className="lead hero-lead">
                FinSight is an Android banking demo designed for blind and low-vision Nigerians. Check your balance,
                hear your recent activity and practise sending money using Nigerian English or Pidgin.
              </p>

              <div className="cta-row">
                <a href="#download" className="btn btn-primary">
                  Download for Android
                </a>
                <a href="#how-it-works" className="btn btn-secondary">
                  See how it works
                </a>
              </div>

              <p className="hero-sim-note">All balances and transfers are simulated.</p>
            </div>

            <div className="hero-visual">
              <figure className="hero-phone">
                <div className="device-frame">
                  <img
                    src="/screenshots/dashboard-light.png"
                    width={780}
                    height={1688}
                    fetchPriority="high"
                    alt="FinSight home screen displaying a simulated ₦128,450.00 balance, FinSight demo account number, Send money, Receive money and Talk to FinSight buttons."
                  />
                </div>
                <figcaption className="hero-caption">FinSight home screen</figcaption>
              </figure>

              <aside className="hero-voice-chip" aria-label="Sample voice prompt">
                <span className="hero-voice-tag">Pidgin voice example</span>
                <p className="hero-voice-quote" lang="pcm">
                  “Abeg, how much remain for my account?”
                </p>
              </aside>
            </div>
          </div>
        </section>

        {/* Problem */}
        <section id="problem" className="section section-compact">
          <div className="container narrow-prose">
            <span className="section-kicker">Why FinSight</span>
            <h2>A simple transfer should be yours to make.</h2>
            <p className="lead prose-lead">
              When important information is only shown on screen, checking a balance or confirming who will receive a
              transfer can mean asking someone else for help. FinSight brings those details into the conversation and
              keeps the final decision with you.
            </p>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">Core Capabilities</span>
              <h2>What you can do with FinSight</h2>
            </div>

            <ul className="capability-list">
              <li>
                <h3>Get started with guidance</h3>
                <p>Choose how to register. You can use the keyboard at every step.</p>
              </li>
              <li>
                <h3>Check your balance and activity</h3>
                <p>Ask FinSight to read your demo balance or recent transactions. You can speak or type.</p>
              </li>
              <li>
                <h3>Practise a transfer</h3>
                <p>
                  Ask FinSight to prepare a transfer to another FinSight demo account. Review the recipient, amount and
                  fee, then confirm on the keypad with your PIN.
                </p>
              </li>
            </ul>

            <p className="supporting-features">
              <strong>Also in this demo build:</strong> Share or listen to receipts, track sample budgets and savings
              goals, check in-app notifications, and try simulated airtime or electricity flows. Voice controls appear on
              everyday screens and stay paused on masked password and PIN screens. Any commercial bank names shown in the
              directory are simulated.
            </p>
          </div>
        </section>

        {/* Transfer Walkthrough */}
        <section id="how-it-works" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">Transfer Walkthrough</span>
              <h2>Try a transfer with your voice</h2>
            </div>

            <div className="walkthrough-grid">
              <div className="walkthrough-content">
                <ol className="walkthrough-steps">
                  <li>
                    <div className="step-body">
                      <h3>Choose voice-guided setup.</h3>
                      <p>
                        Choose Create an account, then Guide me by voice or Continue manually. You can also select Explore demo to try sample data.
                      </p>
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      <h3>Ask FinSight to start a demo transfer.</h3>
                      <p>
                        Open Ask FinSight. Start a voice conversation or type your request. For a transfer to another registered user, choose FinSight under Send money.
                      </p>
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      <h3>Review the details and confirm with your PIN.</h3>
                      <p>
                        Listen to or read the recipient name, amount and fee on the Review transfer screen. When you
                        move to the PIN screen, FinSight pauses the microphone so you type your 4-digit PIN safely on
                        the on-screen keypad.
                      </p>
                    </div>
                  </li>
                </ol>

                <aside className="dialogue-box" aria-label="Example conversation illustration">
                  <p className="dialogue-heading">Example conversation (illustration)</p>
                  <div className="bubble-user">
                    <span className="bubble-tag">User</span>
                    <span lang="pcm">“Abeg, send five thousand naira to this FinSight account.”</span>
                  </div>
                  <div className="bubble-ai">
                    <span className="bubble-tag">FinSight</span>
                    <span lang="pcm">
                      “You wan send <span className="num">₦5,000</span>. The fee na <span className="num">₦0</span>. Make
                      we continue, change the amount or cancel?”
                    </span>
                  </div>
                  <p className="dialogue-footnote">
                    Illustration only. Confirming moves to the keypad screen, where the microphone pauses for PIN entry.
                  </p>
                </aside>
              </div>

              <figure className="walkthrough-figure">
                <div className="device-frame device-frame-clean">
                  <img
                    src="/screenshots/transfer-review-zero.png"
                    width={780}
                    height={1688}
                    loading="lazy"
                    alt="FinSight Review transfer screen showing recipient David Adeyemi, Bank FinSight, Amount ₦5,000.00, Transfer fee ₦0.00, and Confirm ₦5,000.00 button."
                  />
                </div>
                <figcaption className="figure-caption">
                  Review transfer screen: check or hear the recipient, amount and ₦0.00 fee before entering your PIN.
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Accessibility & Language */}
        <section id="accessibility" className="section section-dark">
          <div className="container access-grid">
            <div>
              <span className="section-kicker">Accessibility &amp; Comfort</span>
              <h2>Choose how you use FinSight</h2>
              <p className="lead">
                Open Accessibility before signing in to adjust contrast and reading size. Voice settings include sounds and spoken privacy.
              </p>

              <ul className="dark-benefit-list">
                <li>
                  <strong>TalkBack screen-reader support</strong>
                  <p>
                    Screen titles, control labels and form errors are designed for TalkBack. Independent use with blind participants still needs testing.
                  </p>
                </li>
                <li>
                  <strong>Larger text and high contrast</strong>
                  <p>
                    Switch between Standard, Low-vision and Voice-first modes, enlarge type, strengthen outlines or use
                    Ocean dark mode.
                  </p>
                </li>
                <li>
                  <strong>Listening sounds, vibration and spoken privacy</strong>
                  <p>
                    You can adjust listening cues and vibration. Use headphones before allowing the assistant to speak financial details.
                  </p>
                </li>
              </ul>

              <p className="validation-note">
                <strong>Validation note:</strong> Independent testing with blind Android users is still pending.
              </p>
            </div>

            <div>
              <span className="section-kicker">Nigerian Voice Examples</span>
              <h3 id={langGroupId} className="subsection-h2">
                See what you can say
              </h3>

              <fieldset className="lang-fieldset">
                <legend className="visually-hidden">Select spoken example language</legend>
                <div className="lang-radio-row">
                  <label className={`lang-radio-pill ${langTab === 'english' ? 'is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="voice-language"
                      value="english"
                      checked={langTab === 'english'}
                      onChange={() => setLangTab('english')}
                    />
                    <span>Nigerian English</span>
                  </label>
                  <label className={`lang-radio-pill ${langTab === 'pidgin' ? 'is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="voice-language"
                      value="pidgin"
                      checked={langTab === 'pidgin'}
                      onChange={() => setLangTab('pidgin')}
                    />
                    <span>Nigerian Pidgin</span>
                  </label>
                </div>
              </fieldset>

              <ul className="cmd-list" aria-labelledby={langGroupId}>
                {activeVoiceSet.items.map((item) => (
                  <li key={item.phrase} className="cmd-row">
                    <span className="cmd-task">{item.task}</span>
                    <p className="cmd-phrase" lang={activeVoiceSet.langCode}>
                      {item.phrase}
                    </p>
                    <p>{item.result}</p>
                  </li>
                ))}
              </ul>

              <p className="voice-setting-note">Speech needs microphone permission. Recognition varies by phone and may use cloud transcription over the internet. The accent depends on your installed Android voices.</p>
            </div>
          </div>
        </section>

        {/* Real App Previews */}
        <section id="showcase" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">App Previews</span>
              <h2>See FinSight in action</h2>
              <p className="lead">
                Screens from the Android demo illustrate registration, conversation and zero-fee FinSight transfer
                confirmation.
              </p>
            </div>

            <div className="gallery-grid">
              {FEATURED_PREVIEWS.map((shot) => (
                <figure key={shot.src} className="shot-card">
                  <img
                    src={shot.src}
                    width={780}
                    height={1688}
                    loading="lazy"
                    alt={shot.alt}
                  />
                  <figcaption>
                    <p className="shot-title">{shot.title}</p>
                    <p className="shot-desc">{shot.caption}</p>
                  </figcaption>
                </figure>
              ))}
            </div>

            <details className="disclosure-panel more-screens-box">
              <summary className="disclosure-summary">More app screens</summary>
              <div className="disclosure-body">
                <div className="gallery-grid">
                  {MORE_PREVIEWS.map((shot) => (
                    <figure key={shot.src} className="shot-card">
                      <img
                        src={shot.src}
                        width={780}
                        height={1688}
                        loading="lazy"
                        alt={shot.alt}
                      />
                      <figcaption>
                        <p className="shot-title">{shot.title}</p>
                        <p className="shot-desc">{shot.caption}</p>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            </details>
          </div>
        </section>

        {/* Download & Judge Guide */}
        <section id="download" className="section">
          <div className="container download-layout">
            <div className="download-box">
              <img src="/finsight-wave.png" alt="" aria-hidden="true" className="wave-banner" loading="lazy" />
              <span className="section-kicker section-kicker-turquoise">Android Package</span>
              <h2>Try FinSight on Android</h2>

              <div className="download-cta-block">
                <a
                  className="btn btn-accent download-main-btn"
                  href={RELEASE_CONFIG.apkDownloadUrl}
                  download={RELEASE_CONFIG.apkFileName}
                >
                  Download FinSight for Android
                </a>
                <p className="apk-meta num">Android 7.0 or later · 107.7 MB · v{RELEASE_CONFIG.version}</p>
              </div>

              <p className="download-install-copy">
                Download v{RELEASE_CONFIG.version} from the linked GitHub release. Check the file name and release details before opening it on Android. If prompted, allow installs from that source only for this installation. The two-phone demo needs internet access.
              </p>

              <p className="alt-routes">
                Viewing on a desktop or iPhone?{' '}
                <a href="#showcase">See app previews</a> or read the <a href="#two-phone-demo">written demo</a>.
              </p>

              <details className="release-details">
                <summary>Release details</summary>
                <dl className="release-dl">
                  <div>
                    <dt>GitHub release</dt>
                    <dd>
                      <a href={RELEASE_CONFIG.githubReleaseUrl} target="_blank" rel="noreferrer">
                        v{RELEASE_CONFIG.version} release notes ↗
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt>Package ID</dt>
                    <dd>{RELEASE_CONFIG.packageId}</dd>
                  </div>
                  <div>
                    <dt>Exact file size</dt>
                    <dd className="num">107,687,515 bytes</dd>
                  </div>
                  <div>
                    <dt>SHA-256</dt>
                    <dd className="num sha-val">{RELEASE_CONFIG.apkSha256}</dd>
                  </div>
                </dl>
              </details>
            </div>

            <div className="judge-guide">
              <div className="one-phone-task">
                <span className="section-kicker">Quick Single-Phone Check</span>
                <h3>Try with one Android phone</h3>
                <p className="one-phone-prompt">
                  Explore demo starts with fictional data. It cannot send money to a registered FinSight user.
                </p>
                <p className="one-phone-note">
                  Choose <strong>Explore demo</strong> on the welcome screen. Open <strong>Ask FinSight</strong> and
                  type or say <em>“What’s my balance?”</em> You can also read the balance on Home.
                </p>
              </div>

              <div id="two-phone-demo" className="two-phone-block">
                <h3>Test a transfer between two phones</h3>
                <ol className="judge-steps">
                  <li>
                    <div className="step-body">
                      Install FinSight on two Android devices running <strong>Android 7.0 or later</strong> and connect
                      both phones to the internet.
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      Create <strong>two fresh FinSight demo accounts</strong> (confirm email verification if prompted)
                      and set a 4-digit transaction PIN on each phone. Each opens with a simulated balance of{' '}
                      <strong className="num">₦128,450</strong> and a unique 10-digit FinSight demo account number.
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      Share the second phone’s <strong>FinSight demo account number</strong> using Copy, Share, or by
                      asking FinSight <em>“Read my account number.”</em>
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      On the first phone, open <strong>Send money</strong> (or ask FinSight), select{' '}
                      <strong>FinSight (<span className="num">₦0</span> fee)</strong>, enter the recipient’s account
                      number and verify the name.
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      Send <strong className="num">₦5,000</strong> with a <strong className="num">₦0</strong> fee,
                      review the details and confirm with the sender’s 4-digit PIN on the keypad.
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      Check both phones. Starting from fresh <strong className="num">₦128,450</strong> balances, the
                      expected balances are <strong className="num">₦123,450</strong> for the sender and{' '}
                      <strong className="num">₦133,450</strong> for the recipient, along with updated histories and
                      in-app notifications. If activity looks stale, reopen the app and check both receipts before retrying. This demo does not send Android push alerts.
                    </div>
                  </li>
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* Compact Project & Technical Details */}
        <section id="technology" className="section section-compact">
          <div className="container">
            <details className="disclosure-panel tech-disclosure">
              <summary className="disclosure-summary">Project and technical details</summary>
              <div className="disclosure-body tech-body">
                <p>
                  FinSight separates accessible conversation logic and React Native components from simulated banking
                  persistence so financial institutions can adapt the accessibility layer independently.
                </p>
                <div className="tech-grid">
                  <div>
                    <h3>Android app</h3>
                    <p>
                      Built with Expo 58 and React Native. Android speech services and installed voices vary by device. Typing remains available if speech is unavailable.
                    </p>
                  </div>
                  <div>
                    <h3>Accessibility libraries</h3>
                    <p>
                      Reusable packages handle voice state tracking, Nigerian English and Pidgin phrase understanding,
                      Nigerian bank/telecom pronunciation normalisation, and sensitive-screen microphone locks.
                    </p>
                  </div>
                  <div>
                    <h3>Simulated ledger</h3>
                    <p>
                      Account balances (stored in integer kobo), double-entry ledgers, single-use confirmation snapshots
                      and PIN checks run on Supabase and server-side Edge Functions, isolated from real banks.
                    </p>
                  </div>
                </div>
              </div>
            </details>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <p className="footer-brand">FinSight — Banking beyond sight.</p>
              <p className="footer-tagline">An Android banking demo designed for blind and low-vision Nigerians.</p>
            </div>

            <nav className="footer-links" aria-label="Footer">
              <a href={RELEASE_CONFIG.githubRepoUrl} target="_blank" rel="noreferrer">
                GitHub repository
              </a>
              <a href={`${RELEASE_CONFIG.githubRepoUrl}/blob/master/ARCHITECTURE.md`} target="_blank" rel="noreferrer">
                Architecture docs
              </a>
              <a href={`${RELEASE_CONFIG.githubRepoUrl}/blob/master/ACCESSIBILITY.md`} target="_blank" rel="noreferrer">
                Accessibility docs
              </a>
              <a href={RELEASE_CONFIG.githubReleaseUrl} target="_blank" rel="noreferrer">
                Android release ({RELEASE_CONFIG.version})
              </a>
            </nav>
          </div>

          <p className="footer-disclaimer">
            All account numbers, balances and transfers shown in FinSight are simulated. FinSight is not a licensed bank
            and does not process real money.
          </p>
        </div>
      </footer>
    </>
  );
}
