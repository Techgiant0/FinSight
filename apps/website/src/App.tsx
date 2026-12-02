import React, { useState } from 'react';
import { RELEASE_CONFIG } from './releaseConfig.ts';

const SCREENSHOTS = [
  {
    src: '/screenshots/welcome.png',
    title: 'Voice-Guided First Launch',
    desc: 'TalkBack-prioritised onboarding and accessibility mode picker available before sign-up.',
  },
  {
    src: '/screenshots/dashboard-light.png',
    title: 'Human Rhythm Dashboard',
    desc: 'High-contrast Tidal Ledger home showing Naira balance, simulated NUBAN, and Talk to FinSight.',
  },
  {
    src: '/screenshots/assistant.png',
    title: 'Conversational Voice Assistant',
    desc: 'Responsive Voice Orb with Nigerian English & Pidgin quick commands and continuous follow-up.',
  },
  {
    src: '/screenshots/transfer-banks.png',
    title: 'FinSight & Nigerian Banks',
    desc: 'Select FinSight for ₦0.00 fee peer-to-peer transfers or pick saved beneficiaries.',
  },
  {
    src: '/screenshots/transfer-receipt.png',
    title: 'Atomic Transfer Confirmation',
    desc: 'Signed confirmation snapshot, PIN authorization, double-entry ledger, and instant receipt.',
  },
  {
    src: '/screenshots/insights.png',
    title: 'Financial Insights & Budgets',
    desc: 'Spoken and visual breakdowns of monthly spending categories and alerts.',
  },
  {
    src: '/screenshots/accessibility.png',
    title: 'Customisable Accessibility',
    desc: 'Voice-first, Low-vision scale, spoken privacy guards, speech speed, and listening chime controls.',
  },
  {
    src: '/screenshots/dashboard-dark.png',
    title: 'Ocean Rhythm Dark Mode',
    desc: 'Deep charcoal and turquoise high-contrast theme for light-sensitive and low-vision users.',
  },
];

const COMMAND_EXAMPLES = {
  english: [
    { command: 'What is my account balance?', outcome: 'Reads available balance in spoken Naira while respecting privacy rules.' },
    { command: 'Read my account number.', outcome: 'Speaks your unique 10-digit simulated FinSight NUBAN digit-by-digit.' },
    { command: 'Send five thousand naira to FinSight 8012345678.', outcome: 'Verifies recipient name, prepares a ₦0.00 fee preview, and asks you to authorise.' },
    { command: 'Read my latest transactions.', outcome: 'Summarises recent debits and credits from the ledger.' },
    { command: 'What can I do here?', outcome: 'Gives contextual guidance for whichever screen currently has focus.' },
  ],
  pidgin: [
    { command: 'Abeg, how much I get?', outcome: 'Responds naturally in Pidgin with your exact simulated balance.' },
    { command: 'Send five K give this FinSight account.', outcome: 'Checks beneficiary details, warns on ambiguities, and opens confirmation.' },
    { command: 'Wetin I fit do here?', outcome: 'Explains available screen actions in clear Nigerian Pidgin.' },
    { command: 'Abeg, talk am again.', outcome: 'Repeats the previous spoken reply clearly.' },
    { command: 'How much remain for my account?', outcome: 'Automatically detects Pidgin phrasing and reads your balance.' },
  ],
} as const;

export function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [langTab, setLangTab] = useState<'english' | 'pidgin'>('english');

  const downloadCta = RELEASE_CONFIG.apkAvailable ? (
    <a
      className="btn btn-primary"
      href={RELEASE_CONFIG.apkDownloadUrl}
      download={RELEASE_CONFIG.apkFileName}
      aria-label={`Download FinSight Android APK version ${RELEASE_CONFIG.version}`}
    >
      Download Android App (APK v{RELEASE_CONFIG.version})
    </a>
  ) : (
    <a
      className="btn btn-primary"
      href={RELEASE_CONFIG.githubReleaseUrl}
      target="_blank"
      rel="noreferrer"
      aria-label="Open GitHub Release page for Android APK"
    >
      View Android Release (v{RELEASE_CONFIG.version})
    </a>
  );

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="container nav-inner">
          <a href="#top" className="brand-link" aria-label="FinSight Home">
            <img src="/icon.png" alt="" className="brand-mark" width={34} height={34} />
            <span>FinSight</span>
          </a>

          <nav className="nav-links" aria-label="Primary navigation">
            <a href="#problem">About</a>
            <a href="#features">Features</a>
            <a href="#accessibility">Accessibility</a>
            <a href="#how-it-works">How it works</a>
            <a href={RELEASE_CONFIG.githubRepoUrl} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>

          <div className="nav-actions">
            <a href="#download" className="btn btn-primary">
              Download APK
            </a>
            <button
              type="button"
              className="menu-toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? '✕' : '☰'}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav id="mobile-nav-drawer" className="mobile-drawer" aria-label="Mobile navigation">
            <a href="#problem" onClick={() => setMobileMenuOpen(false)}>
              About
            </a>
            <a href="#features" onClick={() => setMobileMenuOpen(false)}>
              Features
            </a>
            <a href="#accessibility" onClick={() => setMobileMenuOpen(false)}>
              Accessibility
            </a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>
              How it works
            </a>
            <a href="#download" onClick={() => setMobileMenuOpen(false)}>
              Download APK
            </a>
            <a href={RELEASE_CONFIG.githubRepoUrl} target="_blank" rel="noreferrer">
              GitHub Repository
            </a>
          </nav>
        ) : null}
      </header>

      <main id="main-content">
        {/* Hero */}
        <section id="top" className="hero">
          <div className="container hero-grid">
            <div>
              <span className="eyebrow">
                Hackathon Prototype · Android APK v{RELEASE_CONFIG.version} · Simulated Demo Ledger
              </span>
              <h1>Banking beyond sight.</h1>
              <p className="lead">
                FinSight is an AI-powered accessible banking prototype designed to help blind and low-vision
                Nigerians manage their finances through natural voice conversations, TalkBack coordination, and
                inclusive digital controls.
              </p>

              <div className="cta-row">
                <a href="#download" className="btn btn-primary">
                  Download Android App
                </a>
                <a href="#how-it-works" className="btn btn-secondary">
                  Explore How It Works
                </a>
              </div>

              <div className="hero-meta">
                <a href={RELEASE_CONFIG.githubRepoUrl} target="_blank" rel="noreferrer">
                  View GitHub Repository ↗
                </a>
                <span>{RELEASE_CONFIG.minAndroidVersion}</span>
                <span>No Expo Go required</span>
              </div>
            </div>

            <div className="phone-duo" aria-label="FinSight mobile application previews">
              <div className="device-frame">
                <img
                  src="/screenshots/dashboard-light.png"
                  alt="FinSight dashboard showing available simulated balance, unique 10-digit account number, and Talk to FinSight action."
                />
                <div className="device-caption">Tidal Ledger Home</div>
              </div>
              <div className="device-frame offset">
                <img
                  src="/screenshots/assistant.png"
                  alt="FinSight conversational voice assistant displaying the interactive voice orb and Nigerian Pidgin prompts."
                />
                <div className="device-caption">Conversational Studio</div>
              </div>
            </div>
          </div>
        </section>

        {/* Problem & Solution */}
        <section id="problem" className="section">
          <div className="container two-col">
            <div>
              <span className="section-kicker">The Problem</span>
              <h2>Why conventional banking leaves users behind</h2>
              <p className="lead">
                Everyday banking apps assume rapid visual scanning, icon guesswork, and silent visual error states.
              </p>
              <ul className="panel-list">
                <li>
                  <strong>Visually dependent navigation</strong>
                  Icon-only buttons, dense menus, and unlabeled cards make independent discovery difficult for screen-reader users.
                </li>
                <li>
                  <strong>Complex multi-screen transfer flows</strong>
                  Switching repeatedly across bank pickers, tiny inputs, and unannounced validation errors slows routine payments.
                </li>
                <li>
                  <strong>Inaccessible financial information</strong>
                  Balances, tabular amounts, receipts, and charts often fail to read aloud clearly or safely.
                </li>
                <li>
                  <strong>Dependence on sighted assistance</strong>
                  Many users end up sharing sensitive PINs or screens with someone nearby just to confirm basic transactions.
                </li>
              </ul>
            </div>

            <div>
              <span className="section-kicker">Our Solution</span>
              <h2>Accessibility-first, without sacrificing safety</h2>
              <p className="lead">
                FinSight puts conversational independence, privacy, and deterministic financial controls at the core.
              </p>
              <ul className="panel-list">
                <li>
                  <strong>Voice-guided onboarding & navigation</strong>
                  TalkBack detection greets first-time users cleanly and guides registration before opening account features.
                </li>
                <li>
                  <strong>Real-time contextual voice help</strong>
                  Ask &ldquo;Where am I?&rdquo; or &ldquo;What should I do next?&rdquo; on any screen for tailored spoken guidance.
                </li>
                <li>
                  <strong>Nigerian English & Pidgin understanding</strong>
                  Built around Nigerian bank names, MTN/Glo/Airtel normalization, spaced NUBAN digits, and spoken Naira amounts.
                </li>
                <li>
                  <strong>Strict PIN & snapshot boundaries</strong>
                  AI prepares and explains drafts, never executes money movement directly, and always pauses microphones during PIN entry.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Core Features */}
        <section id="features" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">Core Features</span>
              <h2>Engineered end-to-end inside FinSight</h2>
              <p className="lead">
                Every capability below is implemented across our React Native client, TypeScript Accessibility SDK, and hosted Supabase ledger.
              </p>
            </div>

            <div className="feature-grid">
              <article className="feature-cell">
                <span className="feature-index">01</span>
                <h3>Voice-guided banking & onboarding</h3>
                <p>
                  Guided multi-turn voice registration confirms name and email cleanly while protecting passwords and PINs on secure native inputs.
                </p>
              </article>
              <article className="feature-cell">
                <span className="feature-index">02</span>
                <h3>FinSight-to-FinSight P2P transfers</h3>
                <p>
                  Registered users receive a unique 10-digit simulated NUBAN and ₦128,450 opening balance, supporting ₦0.00 fee internal transfers with recipient lookup.
                </p>
              </article>
              <article className="feature-cell">
                <span className="feature-index">03</span>
                <h3>Atomic confirmation & PIN authorization</h3>
                <p>
                  Every transfer locks an immutable server snapshot hash and requires hardware-independent 4-digit PIN verification before debiting and crediting atomically.
                </p>
              </article>
              <article className="feature-cell">
                <span className="feature-index">04</span>
                <h3>Nigerian English & Pidgin dialogue</h3>
                <p>
                  Supports spoken and typed commands, automatic Pidgin detection, voice corrections (&ldquo;No be five thousand, na two thousand&rdquo;), and instant repeat.
                </p>
              </article>
              <article className="feature-cell">
                <span className="feature-index">05</span>
                <h3>History, notifications & insights</h3>
                <p>
                  Real-time incoming and outgoing notifications, shareable receipts, budgets, savings goals, and spoken financial summaries.
                </p>
              </article>
              <article className="feature-cell">
                <span className="feature-index">06</span>
                <h3>Reusable Accessibility SDK</h3>
                <p>
                  Core voice state machine, NLU, TalkBack coordination, and components sit in bank-agnostic packages demonstrated alongside a second fictional bank adapter (NairaTrust).
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">How It Works</span>
              <h2>From APK install to independent transfer</h2>
            </div>

            <div className="journey-grid">
              <ol className="steps-list">
                <li>Download and install the standalone FinSight Android APK.</li>
                <li>Choose standard setup or voice-guided setup before registration.</li>
                <li>Create an account using voice confirmation for name/email and masked keypad entry for password and PIN.</li>
                <li>Receive a unique 10-digit simulated FinSight NUBAN and ₦128,450.00 opening balance.</li>
                <li>Ask FinSight to check your balance, read your account number, or start a transfer.</li>
                <li>Inspect or hear the verified recipient name, fee, and total debit summary.</li>
                <li>Authorise the immutable snapshot safely using your 4-digit PIN (microphone paused).</li>
                <li>Receive double-entry settlement, receipt readout, and live notifications.</li>
              </ol>

              <aside className="dialogue-box" aria-label="Illustrative conversational transfer example">
                <span className="bubble-tag">Illustrative Example Conversation (Nigerian Pidgin)</span>
                <div className="bubble-user">
                  <span className="bubble-tag">User</span>
                  &ldquo;Abeg, send five K give 8034532964 for FinSight.&rdquo;
                </div>
                <div className="bubble-ai">
                  <span className="bubble-tag">FinSight Assistant</span>
                  You wan send five thousand naira give Chinedu Eze for FinSight. Fee na zero naira. Make we continue, change amount, or cancel?
                </div>
                <div className="bubble-user">
                  <span className="bubble-tag">User</span>
                  &ldquo;Confirm.&rdquo;
                </div>
                <div className="bubble-ai">
                  <span className="bubble-tag">FinSight Security Boundary</span>
                  Microphone paused. Please enter your 4-digit transaction PIN on the secure keypad to complete ₦5,000.00.
                </div>
              </aside>
            </div>
          </div>
        </section>

        {/* Accessibility First + Nigerian Voice Experience */}
        <section id="accessibility" className="section section-dark">
          <div className="container">
            <div className="two-col">
              <div>
                <span className="section-kicker">Accessibility First</span>
                <h2>Designed with TalkBack and low-vision ergonomics</h2>
                <p className="lead">
                  Accessible engineering baked into layout order, announcements, chimes, and privacy — without restricting visual polish.
                </p>
                <ul className="panel-list">
                  <li>
                    <strong>Android TalkBack integration</strong>
                    Logical reading order, meaningful state labels, assertive error live regions, and decorative images excluded from focus.
                  </li>
                  <li>
                    <strong>Audible chimes, haptics & TTS idle guards</strong>
                    Immediate listening tones, tactile feedback, and hardware-playback waiting prevent FinSight&rsquo;s microphone from capturing its own speech.
                  </li>
                  <li>
                    <strong>Low-vision & Ocean Dark modes</strong>
                    Responsive type scaling, 48dp+ touch targets, high-contrast outlines, and masked balance toggles.
                  </li>
                </ul>
                <div className="note-box">
                  <strong>Honest validation note:</strong> Automated unit, SDK, component, and security checks pass; independent usability validation with blind Android users on physical hardware is scheduled next before production claims.
                </div>
              </div>

              <div>
                <span className="section-kicker">Nigerian Voice Experience</span>
                <h2>Natural commands in English & Pidgin</h2>
                <div className="lang-tabs" role="group" aria-label="Voice command language examples">
                  <button
                    type="button"
                    className="tab-btn"
                    aria-pressed={langTab === 'english'}
                    onClick={() => setLangTab('english')}
                  >
                    Nigerian English
                  </button>
                  <button
                    type="button"
                    className="tab-btn"
                    aria-pressed={langTab === 'pidgin'}
                    onClick={() => setLangTab('pidgin')}
                  >
                    Nigerian Pidgin
                  </button>
                </div>

                <div className="cmd-grid">
                  {COMMAND_EXAMPLES[langTab].map((item) => (
                    <div key={item.command} className="cmd-row">
                      <q>{item.command}</q>
                      <p style={{ margin: 0, fontSize: '0.9rem', opacity: 0.85 }}>{item.outcome}</p>
                    </div>
                  ))}
                </div>

                <div className="note-box">
                  <strong>Voice & language transparency:</strong> Pronunciation normalisation ensures MTN, GTBank, OPay, BVN, and 10-digit accounts read clearly. Spoken Nigerian accent depends on installed device TTS voice packs (Google Speech Services <code>en-NG</code>). Yoruba, Hausa, and Igbo remain disabled until both speech recognition and synthesis are verified end-to-end.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Application Showcase */}
        <section id="showcase" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">Application Showcase</span>
              <h2>Actual screens from FinSight</h2>
              <p className="lead">
                Captured directly from the running application across light mode, dark mode, voice guidance, and transfer execution.
              </p>
            </div>

            <div className="gallery-grid">
              {SCREENSHOTS.map((shot) => (
                <figure key={shot.title} className="shot-card" style={{ margin: 0 }}>
                  <img src={shot.src} alt={`${shot.title}: ${shot.desc}`} loading="lazy" />
                  <figcaption>
                    <p className="shot-title">{shot.title}</p>
                    <p className="shot-desc">{shot.desc}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* Technology and Innovation */}
        <section id="technology" className="section">
          <div className="container">
            <div className="section-head">
              <span className="section-kicker">Technology & Architecture</span>
              <h2>Separation of Accessibility SDK and banking ledger</h2>
              <p className="lead">
                Core accessibility logic has zero imports from Supabase, Gemini SDKs, or FinSight UI — enabling drop-in adoption via modular banking adapters. FinSight connects to our simulated PostgreSQL ledger and is not integrated with commercial banks.
              </p>
            </div>

            <div className="arch-diagram" aria-label="FinSight technical architecture layers">
              <div className="arch-layer">
                <strong>1. Mobile Client (Expo 58)</strong>
                React Native + TypeScript, Expo Router, Native Speech Recognition, Expo Audio + TTS, Haptics, TalkBack focus coordination.
              </div>
              <div className="arch-layer">
                <strong>2. FinSight Accessibility SDK</strong>
                <code>@finsight/accessibility-core</code>, <code>voice-engine</code>, <code>banking-contracts</code> — NLU, 16-state voice machine, pronunciation dictionary.
              </div>
              <div className="arch-layer">
                <strong>3. Hosted Supabase & Gemini Boundary</strong>
                PostgreSQL BIGINT kobo double-entry ledger, row-level security, canonical lock ordering, PBKDF2 PIN Edge Functions, Gemini education & cloud STT fallback.
              </div>
            </div>
          </div>
        </section>

        {/* Download & Two-User Demo */}
        <section id="download" className="section">
          <div className="container two-col">
            <div className="download-box">
              <img src="/finsight-wave.png" alt="" className="wave-banner" />
              <span className="section-kicker" style={{ color: '#6CDED1' }}>
                Standalone Android Release
              </span>
              <h2 style={{ color: '#FBF7EF' }}>Download FinSight v{RELEASE_CONFIG.version}</h2>
              <p style={{ color: 'rgba(251, 247, 239, 0.86)', margin: '0 0 20px' }}>
                Installs directly on Android phones with bundled JavaScript, native speech recognition, fonts, and assets — no Expo Go or computer required. Internet access is needed for live Supabase cloud accounts and Gemini AI.
              </p>

              <div className="cta-row">
                {RELEASE_CONFIG.apkAvailable ? (
                  <a
                    className="btn btn-accent"
                    href={RELEASE_CONFIG.apkDownloadUrl}
                    download={RELEASE_CONFIG.apkFileName}
                  >
                    Download APK ({RELEASE_CONFIG.apkFileSize})
                  </a>
                ) : (
                  <span className="btn btn-disabled" aria-disabled="true">
                    APK Finalising in Cloud Build…
                  </span>
                )}
                <a
                  className="btn btn-secondary-dark"
                  href={RELEASE_CONFIG.githubReleaseUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Release Notes & SHA-256
                </a>
              </div>

              <div className="spec-grid">
                <div>
                  <span className="spec-label">Version</span>
                  <span className="spec-val num">v{RELEASE_CONFIG.version}</span>
                </div>
                <div>
                  <span className="spec-label">Package ID</span>
                  <span className="spec-val">{RELEASE_CONFIG.packageId}</span>
                </div>
                <div>
                  <span className="spec-label">Min Android</span>
                  <span className="spec-val">{RELEASE_CONFIG.minAndroidVersion}</span>
                </div>
                <div>
                  <span className="spec-label">APK Size</span>
                  <span className="spec-val num">{RELEASE_CONFIG.apkFileSize}</span>
                </div>
              </div>

              <p style={{ fontSize: '0.8rem', color: 'rgba(251, 247, 239, 0.78)', wordBreak: 'break-all', margin: '0 0 12px' }}>
                <strong>SHA-256:</strong> <span className="num">{RELEASE_CONFIG.apkSha256}</span>
              </p>

              <p style={{ fontSize: '0.88rem', color: 'rgba(251, 247, 239, 0.9)', margin: 0 }}>
                <strong>Install steps:</strong> Download the signed APK from our official GitHub Release link, open the file on Android, and allow your browser to install this trusted hackathon package when prompted.
              </p>
            </div>

            <div>
              <span className="section-kicker">Judge Testing Guide</span>
              <h2>Two-User Transfer Demonstration</h2>
              <p className="lead">
                Verify real cloud-backed double-entry transfers between any two Android phones running FinSight:
              </p>
              <ol className="steps-list">
                <li>Install FinSight on two Android phones.</li>
                <li>Register two independent accounts and set each 4-digit transaction PIN.</li>
                <li>Confirm both open with a simulated balance of <span className="num">₦128,450.00</span> and unique 10-digit FinSight account numbers.</li>
                <li>Exchange FinSight account numbers using Copy, Share, or &ldquo;Read my account number&rdquo;.</li>
                <li>Select <strong>FinSight (Free · ₦0.00 fee)</strong> as the recipient bank and enter the recipient&rsquo;s number.</li>
                <li>Transfer <span className="num">₦5,000.00</span> and confirm with your PIN.</li>
                <li>Confirm sender&rsquo;s balance becomes <span className="num">₦123,450.00</span>.</li>
                <li>Confirm recipient&rsquo;s balance becomes <span className="num">₦133,450.00</span>.</li>
                <li>Inspect live transaction histories and incoming/outgoing notifications on both devices.</li>
                <li>Repeat using conversational voice assistance via Talk to FinSight.</li>
              </ol>
              <p style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: '12px' }}>
                Note: Balanced totals assume both accounts are newly registered with no other prior transactions.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <strong style={{ fontSize: '1.2rem', color: '#FBF7EF' }}>FinSight — Banking beyond sight.</strong>
              <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'rgba(251, 247, 239, 0.72)' }}>
                Accessible fintech mobile prototype & open TypeScript Accessibility SDK.
              </p>
            </div>

            <nav className="footer-links" aria-label="Footer project links">
              <a href={RELEASE_CONFIG.githubRepoUrl} target="_blank" rel="noreferrer">
                GitHub Repository
              </a>
              <a href={RELEASE_CONFIG.githubReleaseUrl} target="_blank" rel="noreferrer">
                Android APK Release
              </a>
              <a
                href={`${RELEASE_CONFIG.githubRepoUrl}/blob/master/ARCHITECTURE.md`}
                target="_blank"
                rel="noreferrer"
              >
                Architecture Docs
              </a>
              <a
                href={`${RELEASE_CONFIG.githubRepoUrl}/blob/master/ACCESSIBILITY.md`}
                target="_blank"
                rel="noreferrer"
              >
                Accessibility Docs
              </a>
            </nav>
          </div>

          <p className="footer-disclaimer">
            FinSight is an educational and hackathon prototype. All balances, account numbers, and transactions are simulated. FinSight is not a licensed bank and does not process real money.
          </p>
        </div>
      </footer>
    </>
  );
}
