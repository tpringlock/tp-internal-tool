-- Revert of 0046_billing_period_payments (hand-written, NOT a migration).
-- Drops the payment rows and the invoice columns: the XNCN then falls back to
-- one payment line per period (paid_in_period, unchanged by this revert).
-- Run only after redeploying code that does not read them.

drop table if exists public.billing_period_payments;

alter table public.billing_period_inputs
  drop column if exists invoice_date,
  drop column if exists invoice_no;
