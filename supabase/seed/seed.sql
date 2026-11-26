-- Reproducible Seed Data for Nigerian Banks, System Accounts & Demo Fixtures
INSERT INTO public.system_accounts (id, account_type, balance_kobo) VALUES
  ('sys_opening_equity', 'opening_equity', 0),
  ('sys_nibss_clearing', 'clearing', 0),
  ('sys_fee_revenue', 'fee_revenue', 0),
  ('sys_bill_settlement', 'bill_settlement', 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.banks (code, name, short_name, badge_color, badge_text) VALUES
  ('058', 'Guaranty Trust Bank Plc', 'GTBank', '#DD4F05', 'GT'),
  ('044', 'Access Bank Plc', 'Access Bank', '#EF7D00', 'AB'),
  ('011', 'First Bank of Nigeria Ltd', 'FirstBank', '#003B6F', 'FB'),
  ('033', 'United Bank for Africa Plc', 'UBA', '#D52B1E', 'UBA'),
  ('057', 'Zenith Bank Plc', 'Zenith Bank', '#C8102E', 'Z'),
  ('50211', 'Kuda Microfinance Bank', 'Kuda', '#40196D', 'K'),
  ('999992', 'OPay Digital Services', 'OPay', '#1DCF9F', 'OP')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  short_name = EXCLUDED.short_name,
  badge_color = EXCLUDED.badge_color,
  badge_text = EXCLUDED.badge_text;

