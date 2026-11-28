# Independent regression results

Audit of `3aeb3ac` and the `finsight-audit` remediation on 28 November 2026. Windows with Node 24.13.1 and npm 11.15.0.

| Check | Baseline | After remediation |
|---|---:|---:|
| `npm run typecheck` | 8 workspaces passed | 8 workspaces passed |
| `npm run test` | 25 passed | 28 passed |
| `npm run test:acceptance` | 2 passed | 2 passed |
| `npm run test:integration` | 4 passed | 4 passed |
| `npm run test:security` | 1 passed | 2 passed |
| Total reported by npm suites | 32 passed | 36 passed |
| Isolated PostgreSQL | Outside the npm baseline | 6 migrations applied; `tests/cloud-hardening.sql` passed |
| Edge Function syntax | — | Node TypeScript parser accepted all five entry points and the shared helper |
| Expo Doctor | 20/20 passed | 20/20 passed after development client installation |
| Expo config | Public config resolution passed | Native plugin config introspection passed |
| Android bundle | Sandbox blocked Hermes temporary-file output | Final Android Hermes export completed outside the sandbox |
| Web bundle | — | Final Metro web export completed |
| Hosted Supabase Auth settings | — | HTTPS 200 using configured publishable key |

The four added npm regressions cover app speech privacy and repeat, capture cancellation while permission is pending, the provider's public-topic request body, and PIN attempt counting with concurrent verification and a fake persistence boundary. The SQL fixture separately exercises API role grants, server confirmation data, replay and balanced ledger entries against PGlite with a minimal Supabase Auth schema and roles. Run the same SQL fixture against an isolated full Supabase PostgreSQL instance for deployment parity.

Existing tests target simulator and component behavior. The React Native package's original standalone speech test duplicates a simplified provider contract. The mobile Jest suite actually constructs the provider but still uses a stub module and test renderer. The security npm suite does not contact hosted Supabase. The original TypeScript project list excludes the Deno Edge runtime and the reported syntax check does not replace a Deno deployment test.

The local web preview served successfully. The in-app and Chrome browser connectors were unavailable, and the Windows surface timed out during discovery. The Product Design audit could therefore capture no browser screenshots. Browser runtime checks, Expo Go and standalone APKs, physical Android and TalkBack testing, participant research, authenticated hosted banking, and live Gemini remain pending.
