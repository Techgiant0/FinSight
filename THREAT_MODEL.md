# FinSight Security Threat Model (OWASP MASVS & API Security)

| Threat | Mitigation Implemented | Residual / Production Note |
|---|---|---|
| **Broken Object Level Authorization (BOLA)** | PostgreSQL RLS (`auth.uid() = user_id`) + `FOR UPDATE` ownership checks in `execute_confirmed_transfer`; `FinSightBankingSimulator` checks `senderAccountId` ownership. | Run automated RLS cross-user tests against live Supabase once linked. |
| **Duplicate Debit / Replay** | Unique `idempotency_key` constraint + single-use `confirmation_sessions` (`status = 'used'`) + in-flight mutex. | Persist correlation IDs across distributed workers in production. |
| **Parameter Tampering After Review** | `snapshot_hash` recomputed & verified against `confirmation_sessions`; any mismatch invalidates the session. | Sign snapshots with HMAC-SHA256 in production HSM/KMS. |
| **AI Prompt Injection / Unauthorised Tool Call** | Edge Function enforces `ALLOWED_TOOLS` allowlist + filters against `supportedCapabilities`; no execution tool exists. | Add semantic injection classifier before production. |
| **Sensitive Info Leakage to AI Provider** | `redactSensitiveTokens()` strips 4-digit PIN patterns and 10-digit account numbers; passwords/PINs/tokens never transmitted. | Move to enterprise paid-tier / regional Vertex AI endpoint for production. |
| **Biometric Spoofing** | Device biometrics alone cannot execute transfers; requires valid server session challenge + confirmation snapshot. | Bind hardware keystore asymmetric challenge in production. |
| **Insecure Local Storage** | Sessions stored via chunked `expo-secure-store` (Android Keystore-backed). | Enable device root/tamper detection before production. |

