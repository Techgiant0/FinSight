# FinSight accessibility audit

**Independent banking remains unverified.** Component evidence covers selected accessible labels, first-launch mode selection, assistant fallback, and accessible amount text. The browser connectors were unavailable and Windows window discovery timed out, so the visual assessment is based on the implementation. Android TalkBack, real Nigerian pronunciation, and independent registration and transfers require device and participant sessions.

| ID | Severity | Source evidence and impact | Branch status and test |
|---|---|---|---|
| A11Y-01 | Critical release gate | The independent welcome-to-transfer journey has no participant evidence. Labels and TTS plumbing cannot determine whether the full flow works without sight. | Open. Run all 26 journeys in the physical protocol and record evidence per task. |
| A11Y-02 | High | Native mic support depends on the build, and earlier follow-ups could re-open the microphone after a typed command or before speech finished. The full screen did not show the native result consistently. | Full assistant now shows native results, waits for app speech and rearms only in a foreground voice session. Follow-up is manual with TalkBack while system speech completion is unavailable. Test permission, error, timeout, and background behavior on Android. |
| A11Y-03 | High | Several financial summaries and repeated replies bypassed the spoken-detail preference. Secure screens also exposed assistant entry points. | Sensitive reply categories and repeats now honor privacy. Secure screens remove the assistant action. Continue the screen-by-screen sweep for native announcements and privacy. |
| A11Y-04 | Medium | Context registration is based on mounted components and selected fields. Focus changes, modals, error recovery, large text and registration speech have inconsistent or incomplete evidence. | Open. Record initial and returned focus on each journey, especially navigation back across mounted screens. |

## Interaction modes

- **Standard** uses the conventional Tidal Ledger controls and baseline labels.
- **Low vision** increases typography and contrast and uses larger mode-aware controls on key paths. Check reflow on every form at Android maximum font size.
- **Voice first** prioritizes assistant entry and the microphone in the full assistant. Banking is still available with TalkBack and typed commands. Foreground wake-word activation and always-on capture are outside the tested design.

The palette and typography follow Tidal Ledger. App TTS privacy settings and TalkBack navigation are distinct. A user can deliberately focus private text with TalkBack. Validate announcements and timing with an actual device. [Android accessibility testing](https://developer.android.com/guide/topics/ui/accessibility/testing)

## Language and audio

Local parsing and pronunciation normalization recognize a tested subset of Nigerian English and Pidgin, including amount corrections and common bank or service abbreviations. Full Pidgin response coverage and Nigerian accent are unverified. The app requests `en-NG` for both languages; installed voice inventory and pronunciation vary by device. Azure documents Nigerian-English Ezinne and Abeo voices; an integration would introduce network latency, data handling and service quotas. Gemini TTS also uses network and project quotas. No listening comparisons or paid activation took place. [Azure voice inventory](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=text-to-speech) ? [Gemini pricing and data use](https://ai.google.dev/gemini-api/docs/pricing)
