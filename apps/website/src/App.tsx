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
    title: 'Start your way',
    caption: 'Choose guided setup, create an account manually, sign in or explore the offline demo.',
    alt: 'Finsight welcome screen with Accessibility, Guide me by voice and English or Pidgin options.',
  },
  {
    src: '/screenshots/assistant.png',
    title: 'Speak or type',
    caption: 'Ask about your balance in Nigerian English or Pidgin. You decide whether to hear financial details aloud.',
    alt: 'Ask FinSight with Start voice conversation, Switch to text and a spoken privacy control.',
  },
  {
    src: '/screenshots/notifications.png',
    title: 'See who paid you',
    caption: 'Open an incoming payment alert to check its receipt, even after you sign back in.',
    alt: 'In-app notification for a simulated ₦20,000 payment from Chidi Okafor with a View receipt link.',
  },
];

const MORE_PREVIEWS: AppPreviewItem[] = [
  {
    src: '/screenshots/low-vision.png',
    title: 'Low-vision mode',
    caption: 'Find everyday actions in a single column with larger controls.',
    alt: 'Home with full-width Send money, Receive money and Buy Airtime and Data buttons.',
  },
  {
    src: '/screenshots/voice-first.png',
    title: 'Voice-first mode',
    caption: 'Go straight to your balance or recent activity.',
    alt: 'Voice-first quick actions for hearing your available balance or recent transactions.',
  },
  {
    src: '/screenshots/correction.png',
    title: 'Correct an amount',
    caption: 'Change the amount or choose between people with the same name before reviewing a transfer.',
    alt: 'A Pidgin conversation changes ₦5,000 to ₦2,000 and selects David Okafor from two saved recipients.',
  },
  {
    src: '/screenshots/incoming.png',
    title: 'Review a receipt',
    caption: 'Listen to transaction details or share a readable receipt.',
    alt: 'A simulated credit of ₦20,000 with Read receipt aloud and Share accessible receipt buttons.',
  },
  {
    src: '/screenshots/dashboard-dark.png',
    title: 'Ocean Rhythm dark mode',
    caption: 'Switch to a dark background with turquoise controls.',
    alt: 'Dark home screen with a ₦128,450 simulated balance and recent activity.',
  },
  {
    src: '/screenshots/accessibility.png',
    title: 'Accessibility preferences',
    caption: 'Choose your preferred text size, contrast, motion, vibration and speech settings.',
    alt: 'Accessibility settings with Low-vision mode selected.',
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
          <a href="#top" className="brand-link" aria-label="Finsight home">
            <img src="/icon.png" alt="" className="brand-mark" width={34} height={34} />
            <span className="brand-name">Finsight</span>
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
            <a href="#download" className="btn btn-primary nav-cta-mobile" aria-label="Download Finsight for Android">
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
              <span className="eyebrow">Android · v{RELEASE_CONFIG.version}</span>
              <h1>Banking beyond sight.</h1>
              <p className="lead hero-lead">
                Designed for blind and low-vision Nigerians. Speak or type in Nigerian English or Pidgin to check
                your balance, send simulated money and find out who paid you.
              </p>

              <div className="cta-row">
                <a
                  className="btn btn-primary"
                  href={RELEASE_CONFIG.apkDownloadUrl}
                  download={RELEASE_CONFIG.apkFileName}
                  aria-describedby="hero-apk"
                >
                  Download Android APK
                </a>
                <a href="#how-it-works" className="btn btn-secondary">
                  See how it works
                </a>
              </div>

              <p id="hero-apk" className="hero-sim-note">
                {RELEASE_CONFIG.minAndroidVersion} · {RELEASE_CONFIG.apkFileSize} · Simulated money only
              </p>
              <a className="install-link" href="#download">Installation guide and file details</a>
            </div>

            <div className="hero-visual">
              <figure className="hero-phone">
                <div className="device-frame">
                  <img
                    src="/screenshots/dashboard-light.png"
                    width={390}
                    height={844}
                    fetchPriority="high"
                    alt="Finsight home screen displaying a simulated ₦128,450.00 balance, Send money, Receive money and Ask FinSight buttons."
                  />
                </div>
                <figcaption className="hero-caption">Finsight home · Demo account</figcaption>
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
            <span className="section-kicker">Why Finsight</span>
            <h2>A simple transfer should be yours to make.</h2>
            <p className="lead prose-lead">
              When important information is only shown on screen, checking a balance or confirming who will receive a
              transfer can mean asking someone else for help. Finsight brings those details into the conversation and
              keeps the final decision with you.
            </p>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">Core Capabilities</span>
              <h2>What you can do with Finsight</h2>
            </div>

            <ul className="capability-list">
              <li>
                <h3>Get started with guidance</h3>
                <p>Use voice guidance or type your details. Always type passwords, verification codes and PINs privately.</p>
              </li>
              <li>
                <h3>Check your balance and activity</h3>
                <p>Ask FinSight to read your demo balance or recent transactions. You can speak or type.</p>
              </li>
              <li>
                <h3>Practise a transfer</h3>
                <p>
                  Two registered users can send and receive simulated money with no Finsight transfer fee. Check
                  the name and amount, then confirm with your PIN.
                </p>
              </li>
            </ul>

            <p className="supporting-features">
              <strong>Try it in {RELEASE_CONFIG.version}</strong> · Say “I want to log in” on the welcome screen or “I want to make a transfer” in Ask FinSight. For a new recipient, have the bank and account number ready. Spoken payment alerts are optional and work while Home is open.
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
                      <h3>Choose how to get started.</h3>
                      <p>
                        Select Create an account, then Guide me by voice or Continue manually. To practise with fictional data on one phone, select Explore demo.
                      </p>
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      <h3>Ask FinSight to start a demo transfer.</h3>
                      <p>
                        Open Ask FinSight. Start a voice conversation or type your request. For a transfer between registered users, sign in and choose Finsight under Send money.
                      </p>
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      <h3>Review the details and confirm with your PIN.</h3>
                      <p>
                        Listen to or read the recipient name, amount and fee on the Review transfer screen. When you
                        move to the PIN screen, Finsight pauses the microphone so you type your 4-digit PIN safely on
                        the on-screen keypad.
                      </p>
                    </div>
                  </li>
                </ol>

                <aside className="dialogue-box" aria-label="Example conversation illustration">
                  <p className="dialogue-heading">Example conversation (illustration)</p>
                  <div className="bubble-user">
                    <span className="bubble-tag">User</span>
                    <span lang="pcm">“Abeg, send five thousand naira to this Finsight account.”</span>
                  </div>
                  <div className="bubble-ai">
                    <span className="bubble-tag">Finsight</span>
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
                    src="/screenshots/transfer-review.png"
                    width={390}
                    height={844}
                    loading="lazy"
                    alt="Transfer review for a simulated ₦2,000 payment to Amina Yusuf at GTBank with a ₦10 fee and a ₦2,010 total."
                  />
                </div>
                <figcaption className="figure-caption">
                  This simulated GTBank example includes a ₦10 fee. Transfers between Finsight accounts cost ₦0.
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
              <h2>Choose how you use Finsight</h2>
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
              <h2>See Finsight in action</h2>
              <p className="lead">
                These web previews show how to start, ask a question and check an incoming payment.
                The Android layout may vary by phone.
              </p>
            </div>

            <div className="gallery-grid">
              {FEATURED_PREVIEWS.map((shot) => (
                <figure key={shot.src} className="shot-card">
                  <img
                    src={shot.src}
                    width={390}
                    height={844}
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
                        width={390}
                        height={844}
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

        {/* Download and testing guide */}
        <section id="download" className="section">
          <div className="container download-layout">
            <div className="download-box">
              <img src="/finsight-wave.png" alt="" aria-hidden="true" className="wave-banner" loading="lazy" />
              <span className="section-kicker section-kicker-turquoise">Android · v{RELEASE_CONFIG.version}</span>
              <h2>Get Finsight</h2>
              <p>Register online to try transfers between two phones, or explore the offline demo. No Expo Go required.</p>

              <div className="download-cta-block">
                <a
                  className="btn btn-accent download-main-btn"
                  href={RELEASE_CONFIG.apkDownloadUrl}
                  download={RELEASE_CONFIG.apkFileName}
                  aria-describedby="apk-meta"
                >
                  Download Finsight APK
                </a>
                <p id="apk-meta" className="apk-meta num">
                  {RELEASE_CONFIG.minAndroidVersion} · ARM64 or ARMv7 · {RELEASE_CONFIG.apkFileSize}
                </p>
              </div>

              <p className="download-install-copy">
                Open <strong>{RELEASE_CONFIG.apkFileName}</strong> from Downloads and tap Install. If Android asks,
                allow installs for that source only, then turn the permission off after installation.
              </p>
              <p className="download-install-copy">
                Open <strong>Finsight</strong>. Look for the black and gold icon. This version installs alongside earlier versions.
                In <strong>Profile → Voice &amp; language settings</strong>, turn on Automatic follow-up listening,
                Longer speaking pauses and Spoken payment alerts to try the new features.
              </p>

              <p className="alt-routes">
                Viewing on a desktop or iPhone?{' '}
                <a href="#showcase">See app previews</a> or read the <a href="#two-phone-demo">written demo</a>.
              </p>

              <details className="release-details">
                <summary>Check file details and SHA-256</summary>
                <dl className="release-dl">
                  <div>
                    <dt>GitHub release</dt>
                    <dd>
                      <a href={RELEASE_CONFIG.githubReleaseUrl} target="_blank" rel="noreferrer">
                        v{RELEASE_CONFIG.version} on GitHub ↗
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt>Package ID</dt>
                    <dd>{RELEASE_CONFIG.packageId}</dd>
                  </div>
                  <div>
                    <dt>Exact file size</dt>
                    <dd className="num">{RELEASE_CONFIG.apkBytes.toLocaleString('en-US')} bytes</dd>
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
                <span className="section-kicker">Offline demo</span>
                <h3>Try with one Android phone</h3>
                <p className="one-phone-prompt">
                  Explore demo starts with fictional data. It cannot send money to a registered Finsight user.
                </p>
                <p className="one-phone-note">
                  Choose <strong>Explore demo</strong> on the welcome screen. Open <strong>Ask FinSight</strong> and
                  type or say <em>“What’s my balance?”</em> Then try “Send five thousand to someone outside my beneficiaries.”
                  Say “Kuda” and give the practice account number in two groups, <span className="num">0678</span> and{' '}
                  <span className="num">912345</span>. Check for Bola Ogunleye, then say “Cancel.”
                </p>
              </div>

              <div id="two-phone-demo" className="two-phone-block">
                <h3>Test a transfer between two phones</h3>
                <ol className="judge-steps">
                  <li>
                    <div className="step-body">
                      Install Finsight on two <strong>{RELEASE_CONFIG.minAndroidVersion}</strong> phones and connect
                      both phones to the internet.
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      Choose <strong>Create an account</strong> on each phone. Use different email addresses,
                      verify each address when prompted and set a private 4-digit transaction PIN. Each opens with a simulated balance of{' '}
                      <strong className="num">₦128,450</strong> and a unique 10-digit Finsight demo account number.
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      Share the second phone’s <strong>Finsight demo account number</strong> using Copy, Share, or by
                      asking Finsight <em>“Read my account number.”</em>
                    </div>
                  </li>
                  <li>
                    <div className="step-body">
                      On the first phone, open <strong>Send money</strong> (or ask Finsight), select{' '}
                      <strong>Finsight (<span className="num">₦0</span> fee)</strong>, enter the recipient’s account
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
                      in-app notifications. Keep the receiving phone on Home to hear the alert. To hear the amount
                      and sender, enable <strong>Allow spoken financial details</strong> in Ask FinSight in private.
                      While open, the app checks for updates every 15 seconds. If a payment
                      is unclear, check both histories before trying again. Android push alerts are unavailable.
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
                  Finsight separates accessible conversation logic and React Native components from simulated banking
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
              <p className="footer-brand">Finsight — Banking beyond sight.</p>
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
                Android release on GitHub (v{RELEASE_CONFIG.version})
              </a>
            </nav>
          </div>

          <p className="footer-disclaimer">
            All account numbers, balances and transfers shown in Finsight are simulated. Finsight is not a licensed bank
            and does not process real money.
          </p>
        </div>
      </footer>
    </>
  );
}
