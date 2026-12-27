# Accessibility audit · FinSight · 27 December 2026

**Decision** — Continue to a supervised accessibility pilot only after installing the candidate on Android. Independent use by a blind person remains unverified. [Audit PR](https://github.com/Techgiant0/FinSight/pull/1) · [Prior report](https://github.com/Techgiant0/FinSight/blob/b9a07bcc1a0b12ae3bfecbc7b93eb50ac3e6da3e/ACCESSIBILITY_AUDIT_REPORT.md)

The review used [WCAG 2.2](https://www.w3.org/TR/WCAG22/) as a design and web-testing reference and [Android accessibility guidance](https://developer.android.com/guide/topics/ui/accessibility/apps) for native controls. The shared design targets 48 dp controls, scalable text, DM Sans and Atkinson Hyperlegible. These are design goals. The work does not establish WCAG conformance or Android screen-reader usability.

## Journey findings

| Journey | What changed and why | Observed evidence | Outstanding check |
| --- | --- | --- | --- |
| First launch | Grouping could swallow the guide action. Keep the card's children navigable. For a screen reader or voice-first mode, offer Guide me by voice early and omit decorative art. Hide it on compact screens too. Keep Create an account, Sign in and Explore demo together with optional language and accessibility controls. | Web preview at 390 × 844 exposed all three actions, preference controls and the guide. Native component test checks absence of the old dock. | Real TalkBack order, first announcement, navigation without sight, 200% text. |
| Registration | Distinct voice and manual paths use the same draft. Confirm or correct dictated names and email. Manual review no longer asks someone to speak. Four profile steps agree. New PIN setup is separate. Errors use live regions. | Manual browser journey reached both password inputs. Jest checked a mismatch, a guided exchange, permission changes, switching to secure entry and voice-assisted sign-in. | Keyboard focus, editing after interruption, real OTP and recovery, rapid switch with a physical mic. |
| Credentials | Require typed entry. Secure screens suspend capture and hide assistant controls. OTP, PIN, current and replacement passwords are masked by default. Demo credentials are fixtures. | Code tracing, mock capture and rendered components. | Verify Android mic privacy indicator, TalkBack secure-key echo, keyboard dictation settings and autofill. App controls cannot govern a third-party keyboard. |
| Home and navigation | Use a consistent Ask FinSight entry. Visible Alerts and Theme text now appear in their accessible names. Small headers wrap. The focused route owns screen context. The mounted stack cannot freely overwrite the active prompt. | Web checks of Home, small/dark, low-vision and voice-first. Press Back after the receipt and verify the badge. | TalkBack focus restoration after Back, native sheets, permission dialogs and deep links. An announcement alone does not move focus. |
| Assistant | Separate microphone preparation from capture. Offer text, pause, stop and retry. Avoid a second home microphone and a persistent bottom bar. Hold spoken financial consent only for the current session. | Ten simulated turns and typed Pidgin correction. Session test keeps language, clears previous review, reply and financial speech consent. | Physical latency, simultaneous TalkBack and TTS, calls, Bluetooth, very quiet speech and VAD cut-off. |
| Send and receive | Distinguish external demo recipients from FinSight, include bank and number in selection, announce amounts and digit buttons, make fees visible before authorisation. Offline numbers say they cannot receive registered payments. | Browser executed a GTBank simulation. Local SQL checked both real fixture IDs. | Confirm TalkBack reads the correct recipient, account digits, fee, total, keypad and completion exactly once. |
| Receipts and alerts | Replace a colour-only read indicator with Read or Unread. Open the linked owner's transaction. Offer retry on fetch failure. New simulated credits and bills carry their own IDs. | Tapped both seeded and newly generated incoming alerts. Measured badge changes. PostgreSQL checked cross-user filtering and durable read state. | Share sheet cancellation, long names, cold launch, no unrequested audible balances. |
| Services and settings | Announce checked states for language, interaction modes, telcos, plans and electricity providers. Allow wrapped controls. Expose data errors and avoid invented tokens. Preserve a manual route through all secure actions. | Web ran data and electricity purchases and checked alternative modes. Jest verified the offline-only security switches and headphone reminder. Other settings and tracker flows received source review. | Large text on each remaining screen, external keyboard and switch access. |
| Website | Keep skip navigation, visible focus, honest download copy and Escape returning focus to the menu button. Serve bundled fonts. | Chromium desktop and mobile, open menu, anchors and keyboard focus. | Real browser/screen-reader combinations and APK download on-device. |

## Visual and speech details

- Standard keeps Tidal Ledger and Human Rhythm. Low-vision removes the noisy balance decoration, stacks money actions and expands service names. Voice-first prioritises spoken balance and activity actions. Text and ordinary controls remain available. Switching interaction mode does not grant microphone or financial speech permission.
- Ocean Rhythm, high contrast, system theme and reduced motion were traced to shared preferences and navigation. Orange badge backgrounds with white labels were below normal-text contrast in sampled combinations. Dark lettering and revised colour choices correct those samples. The scans do not cover every image overlay, font weight, focus outline or native control.
- Applicable criteria include 1.3.1 and 1.3.2 for relationships and sequence, 1.4.3, 1.4.4 and 1.4.10 for contrast and reflow, 2.1.1 for keyboard use, 2.4.3, 2.4.7 and 2.4.11 for focus, 2.5.3 and 2.5.8 for names and target size, 3.3.1, 3.3.2, 3.3.4 and 3.3.8 for accessible input and confirmation, and 4.1.2 and 4.1.3 for semantics and updates.
- Verbal financial details require opt-in for assistant replies and automatic alerts. Explicit one-time actions such as Speak balance or Read receipt are user requests. TalkBack may also vocalise focused text. Check the privacy behaviour with a headset. Tactile events are wired to feedback preferences. Neither phone vibration nor pronunciation was measured here.
- Browser accessibility APIs can report screen-reader capability even without TalkBack. Automated scans of rendered pages use axe's WCAG A/AA tags. They do not simulate a blind user. Initial label violations on notifications and low-vision controls were corrected and rescanned.

## Browser evidence

All eight images are **Expo web previews** containing fictional data. They depict the current viewport. The scrollable screen continues beyond some captures.

| Stage | Screenshot |
| --- | --- |
| Entry | [Welcome and optional guidance](docs/audit/welcome.png) |
| Signup | [Profile review](docs/audit/review.png) · [Masked credentials](docs/audit/password.png) |
| Modes | [Low-vision home](docs/audit/Low-vision-home.png) · [Voice-first home](docs/audit/Voice-first-home.png) |
| Transfer | [GTBank review](docs/audit/transfer-review.png) · [Typed Pidgin correction](docs/audit/correction.png) |
| Receipt | [Seeded Chidi credit](docs/audit/incoming.png) |

Run the [Android checklist](ANDROID_MANUAL_TEST_CHECKLIST.md) before making independent-use claims. Include blind and low-vision participants, log assistance needed at each step and prioritise any blocked secure step above visual polish.
