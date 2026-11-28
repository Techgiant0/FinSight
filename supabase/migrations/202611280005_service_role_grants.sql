-- Ensure server-side Edge Function adminClient (service_role) retains full table & sequence access
-- while anon/authenticated remain strictly blocked on private tables.
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
