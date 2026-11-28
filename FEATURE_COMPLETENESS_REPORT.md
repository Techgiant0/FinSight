# FinSight feature completeness

Classification reflects this branch and independent evidence. Financial operations are simulations even where backed by Supabase. Native device and screen-reader claims remain pending across all rows.

| Area | Classification | Evidence and gap |
|---|---|---|
| First launch and welcome | Implemented, requires device verification | Welcome and first-launch mode card precede sign-in; targeted component test. Verify entry focus, guidance consent and return visits. |
| Registration and onboarding | Implemented, insufficiently tested | Guided name/email review, secure password entry and Supabase signup are wired. Isolated guidance engine is tested. Validate voice field correction and startup focus. |
| Login | Implemented, insufficiently tested | Supabase password authentication and explicit demo entry. Cloud account and restored navigation need an Android test. |
| Email verification | Blocked by external configuration | Screen calls Supabase signup OTP verification. Verify template, OTP delivery, expiry, and inaccessible-link alternatives with a fictional inbox. |
| Password recovery | Implemented, blocked by deployment configuration | Same-device PKCE callback is wired. Add the redirect to the allowed URLs and test email delivery and update. |
| PIN creation and change | Implemented, insufficiently tested live | PIN credential storage, shared lockout and secured rotation are present. Exercise setup, change, locked states and old PIN rejection. |
| Dashboard and balances | Simulated by design | Simulator tested; cloud reads accounts with RLS. Mode variants and accessible amounts require TalkBack and reflow testing. |
| Transfers | Simulated by design | Local lifecycle and ledger exercised. Migration SQL fixture verifies the cloud review, one debit and replay. Native and hosted workflows remain pending. |
| Receiving money | Simulated by design, cloud partial | Account details and guarded copy. Incoming credit simulation is local-only. |
| Beneficiaries | Partially implemented | Saved list, resolution and deletion. Add screen hardcodes GTBank; cloud and local directory entries are demo data. |
| Transaction history | Simulated by design | Direction, query, amount and display data use bank adapters. Voice date filters now apply Lagos boundaries. Search pagination and all voiced variations remain open. |
| Receipts | Simulated by design | Local result and transaction detail. Cloud transfer receipts require authoritative transaction data. Test uncertain result recovery on native. |
| Statements | Partially implemented | Shareable text and local date period. Screen fixes the November 2026 label and cloud adapter uses a limited recent slice and seeded opening value. Exclude cloud statements from the demo path. |
| Financial insights | Partially implemented | Deterministic summaries on simulated data. Audit date and category boundaries, pagination, and chart alternatives. |
| Budgets | Partially implemented | Seeded category data and Food budget action. General multi-category lifecycle and accessible alerting remain incomplete. |
| Savings | Partially implemented | Seeded goals and top-ups exist. Goal creation and reliable ledger-backed contributions are absent from the complete user journey. |
| Airtime and data | Simulated by design, insufficiently tested live | Mock plans/routes with keyed ledger calls. Uses active account, secure PIN and simulated purchase. Verify retry behavior and no real fulfillment. |
| Electricity | Simulated by design, insufficiently tested live | DISCO selection, secure PIN and ledger call. Token is a labeled fixture. |
| Notifications | Partially implemented | App store supports read state and local events. Cloud synchronization, push delivery and settings enforcement need implementation or evidence. |
| Education | Simulated static content | In-app lessons and speech. Gemini explanations are limited to public topics; live entitlement and Pidgin output remain unverified. |
| Profile | Partially implemented | Session identity display. Account detail editing and cloud preferences require evidence. |
| Security | Partially implemented | Secure PIN and protected routes. Cloud transfers rely on server PIN; local biometrics are a demo interaction. |
| Accessibility settings | Implemented, requires device verification | Mode, typography, speech, theme, and preference controls. Preference persistence and system behavior are incomplete. |
| Help and support | Partially implemented | FAQ and app guidance. Dedicated accessible support channel is absent. |
| Assistant | Partially implemented | Deterministic commands and active drafts, training phrases and text fallback. Public-topic Gemini and native mic require live checks. Continuous contextual capture remains limited on TalkBack. |
| NairaTrust | Simulated by design | Embedded fictional adapter, host capabilities and separate simulation. Independent app packaging, provider replacement in an external host and real integration remain unverified. |
| Offline demo | Simulated by design | Explicit local entry and disconnected deterministic interactions. Verify airplane-mode standalone APK launch and recovery while a cloud session remains selected. |
