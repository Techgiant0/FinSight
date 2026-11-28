-- FinSight Explicit Table Privileges for Authenticated Role (Paired with Strict RLS)
-- Keeps system_accounts, transaction_pin_credentials, and audit_records strictly server-only.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Read-only directory & immutable financial tables (writes happen only via SECURITY DEFINER RPCs / Edge Functions)
GRANT SELECT ON TABLE
  public.banks,
  public.accounts,
  public.transactions,
  public.ledger_entries,
  public.confirmation_sessions,
  public.security_events
TO authenticated;

-- User-owned preference, beneficiary & planning tables (protected by auth.uid() = user_id RLS policies)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.beneficiaries,
  public.accessibility_preferences,
  public.user_settings,
  public.budgets,
  public.budget_categories,
  public.savings_goals,
  public.notifications,
  public.ai_conversation_sessions,
  public.ai_conversation_messages
TO authenticated;

-- Explicitly revoke direct client access to server-only sensitive tables
REVOKE ALL ON TABLE
  public.system_accounts,
  public.transaction_pin_credentials,
  public.audit_records
FROM PUBLIC, anon, authenticated;
