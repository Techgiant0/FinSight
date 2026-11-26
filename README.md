# FinSight — AI-Powered Financial Accessibility Platform

FinSight is an Android-first accessible banking prototype and reusable, bank-agnostic **Accessibility SDK** designed primarily for blind and low-vision users in Nigeria, while preserving the refined **Ocean + Human Rhythm ("Tidal Ledger")** visual experience for sighted users.

> **Important Simulation Notice:** All accounts, balances (`₦128,450.00` primary demo, `₦75,500.00` acceptance fixture), Nigerian bank directory lookups, transfers, airtime/data/electricity purchases, and partner bank interactions (`NairaTrust MFB`) are **simulated**. No real money moves and no live banking rails are connected.

## Products in This Monorepo

1. **Product A — FinSight Mobile App (`apps/mobile`)**: Expo SDK 58 + React Native 0.88 + Expo Router + TypeScript strict mode.
2. **Product B — FinSight Accessibility SDK (`packages/accessibility-core`, `packages/accessibility-react-native`, `packages/voice-engine`, `packages/banking-contracts`)**: Reusable headless accessibility, voice NLU, TalkBack coordination, and UI primitives that any Nigerian bank/fintech can adopt without coupling to FinSight branding, Supabase, or Gemini.

## Quick Start (Zero External Credentials Required)

```bash
npm install
npm run typecheck
npm run test
npm run test:acceptance
npm run test:security
npm run mobile
```

## Demo Credentials & Fixtures

- **Primary Demo Account:** Tap **Explore demo (₦128,450.00)** on the Welcome screen (`Simon Samuel · 0123456789 · GTBank`).
- **Demo Transaction PIN:** `1234` (never use a real banking PIN or speak it aloud).
- **Acceptance Test Fixture (₦75,500.00):** Switchable anytime from **Profile -> Load acceptance test fixture**.
- **Partner SDK Demo:** Tap **Partner SDK demo: NairaTrust Bank** on Welcome or Profile to see the same SDK run against an independent mock institution (`₦245,000.00`, `₦25.00` fee, subset capabilities).

## Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md) — How every layer and package communicates
- [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md) — Beginner-friendly setup, Android local tools guide, troubleshooting
- [SDK_INTEGRATION.md](SDK_INTEGRATION.md) — Bank-agnostic `BankingAdapter` & provider guide
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) — PostgreSQL BIGINT kobo ledger & RLS design
- [SECURITY.md](SECURITY.md) & [THREAT_MODEL.md](THREAT_MODEL.md) — OWASP MASVS & NDPA privacy notes
- [ACCESSIBILITY.md](ACCESSIBILITY.md) — WCAG 2.2 AA, TalkBack coordination, and testing checklist
- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — Competition live walkthrough script
- [TEST_REPORT.md](TEST_REPORT.md), [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), [PROGRESS.md](PROGRESS.md)

