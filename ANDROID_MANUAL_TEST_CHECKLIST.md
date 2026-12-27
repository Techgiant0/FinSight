# FinSight Android field check

Use a signed **build of this branch** and a disposable staging project with migration 008 and the reviewed functions. The public v1.0.3 APK predates these fixes. Use fictional identities, two separate test inboxes and invented secrets. Never say, record or send a password, verification code or PIN. Do not reset anyone else's demo or use real money.

Record the build SHA, phone model, Android and TalkBack versions, speech engine, voice locale, headset or speaker, network and mode. Mark each item pass, fail or blocked. Record only redacted references, never raw audio or credentials.

## First five minutes

- [ ] Clear data on the test installation. Enable TalkBack **before** opening. Use swipe navigation without looking. Find Accessibility, Guide me by voice, Create an account, Sign in and Explore demo. No forced setup or overlapping toolbar.
- [ ] Deny microphone permission. Choose manual signup. Try a malformed email, edit the name, confirm the profile and try mismatched passwords. Errors must be announced and fields editable. Complete account A without speech.
- [ ] For account B, allow the mic once. Speak a Nigerian name, correct it, confirm a spoken email with “at” and “dot”, switch to typing and back. Verify each accepted field survives. Password, OTP and PIN must have no recording indicator or assistant control.
- [ ] With confirmations enabled, try an expired code, resend and use the latest message. Check duplicate registration and recovery using the reset link on the requesting phone. With confirmations disabled, expect direct PIN setup. Interrupt setup and sign in again. Finish the missing PIN and reach Home.
- [ ] Relaunch, sign out, use Back and sign in as a different user. Check that no prior balance, receipt, alert, draft, conversation or permission to speak private details remains. Test expiry and a network interruption. Confirm an old PIN is required to change it.

## One uninterrupted conversation

- [ ] In private, enable spoken financial details for the session. Open Ask FinSight and start **once**. In the offline fixture with both Davids, try the ten lines below, waiting for each reply. Keep the microphone untouched. Record the first missed turn, any self-transcription and time from last word to reply and from reply to ready. On a different fixture, substitute its saved beneficiaries.
1. “How much I get for my account?”
2. “Who send me money?”
3. “How much I don spend this week?”
4. “Abeg repeat am.”
5. “Abeg send five thousand give David.”
6. “No be five thousand, na two thousand.”
7. “David Okafor.”
8. “How much go remain?”
9. “Cancel.”
10. “Wetin remain for my account?”

- [ ] Require a clarification before choosing David. Verify ₦2,000, the selected bank, the fee and cancellation with **no debit**. Only expect Listening once capture works. Separately test silence, background, phone call, Pause, Resume, interrupt, offline service and permission recovery. Typing alone must never turn on capture.
- [ ] Check MTN letter by letter, GTBank, OPay, PalmPay, Moniepoint, UBA, names, leading-zero account digits and ₦2,000.50. Compare English and Pidgin. Disable private speech and check incoming alerts on speaker. Repeat with TalkBack alone and with a headset.

## Two phones and accessibility

- [ ] Use **registered** A and B, one per phone. Record starting balances. Copy B's number from Receive. On A choose FinSight, confirm B's name and a ₦0 fee for ₦5,000. Cancel once, try a wrong PIN once, then approve once. Failed attempts must move nothing.
- [ ] With B online and foregrounded, wait one refresh interval (15 seconds plus network time). A loses exactly ₦5,000 and B gains exactly ₦5,000. Check one debit, one credit, one new alert each, the correct receipt on tap, the credit reference ending in `-CR`, and unread count decreasing once. Sign B out and back in. Repeat with B backgrounded, then reopen. No Android push is expected.
- [ ] Test self and invalid numbers. Compare an external simulation with a ₦10 fee. Interrupt the connection after submitting, check Activity and retry only the same pending confirmation. Stop for reconciliation on any uncertain result.
- [ ] Repeat the essential journey at largest text and display sizes, low-vision mode, dark mode, reduced motion and voice-first mode. Check keyboard clearance, focus after Back and dialogs, target sizes, receipt sharing and all error announcements.
- [ ] Invite a consenting blind participant to repeat first launch through receiving and reviewing a transfer unaided. Record where assistance was needed. A sighted developer using TalkBack cannot establish independent use.

**Stop rollout** for an incorrect recipient, missing credit, duplicate debit, audible secret, unsolicited recording, inaccessible secure step or stale account shown after sign-out. Keep staging history intact for review.
