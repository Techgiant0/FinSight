# FinSight Accessibility Architecture & Testing Matrix

## Implemented Controls
- **Screen Reader Coordination (`AnnouncementCoordinator`):** Monitors `AccessibilityInfo.isScreenReaderEnabled()`, avoids double-speaking live regions already handled by TalkBack, and routes announcements through `AccessibilityInfo.announceForAccessibility` when assistant speech is turned off.
- **Three Unified Modes:** `Standard`, `Low-Vision` (typography scale boost + high-contrast option), and `Voice-First` — all backed by the same banking adapter and state.
- **Touch Targets & Semantics:** `48dp` minimum control height, `55dp` primary buttons, `accessibilityRole="header"` headings, `accessibilityLiveRegion` error/status banners, non-colour status icons + text.
- **Privacy Controls:** Users control `speakSensitiveInfo`, `assistantSpeechEnabled`, `headphoneOnlyAudio`, and `hideBalancesVisually`.

## Verification Matrix
| Check | Status | Notes |
|---|---|---|
| TypeScript & Design Token Minimums (48dp, HC tokens) | **Automated Pass** | `packages/design-system/src/tokens.test.ts` |
| AnnouncementCoordinator TalkBack/Privacy Logic | **Automated Pass** | `packages/voice-engine/src/voice.test.ts` |
| Spoken Naira Formatting & Confusable Amount Warnings | **Automated Pass** | `packages/shared-types`, `packages/voice-engine` |
| Physical Android TalkBack Walkthrough & Device Scaling | **Pending Physical Device** | Requires local Android emulator / physical device with TalkBack enabled |
| Blind & Low-Vision Participant Usability Study | **Not Yet Tested** | Required before any real-world production launch |

