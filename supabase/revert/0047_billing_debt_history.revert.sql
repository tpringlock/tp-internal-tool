-- Revert of 0047_billing_debt_history (hand-written, NOT a migration).
-- Drops the hand-kept invoice / payment lines: the Biên bản xác nhận công nợ
-- then prints one line "Công nợ đến hết tháng …" again (opening_debt, unchanged
-- by this revert). Back up first (backup-billing-debt-history.sql) and run only
-- after redeploying code that does not read the table.

drop table if exists public.billing_debt_history;
