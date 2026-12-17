-- Standard Bundles become a Commission Services product on the v2 API.
--
-- Commission-key orders are sold at face value (bundle_orders.price_tier =
-- 'commission') and pay the partner commission_share_percent of what the provider
-- paid us, exactly like bill payments. See lib/commission-earning.ts.
--
-- Run AFTER 20261215000000_bundle_api.sql. /admin/standard-bundles refuses to open
-- the API until both have run (it probes bundle_orders.commission_earned).

-- What the partner was paid on this order. Written with commission_credited_at
-- (which already exists on bundle_orders) as one claim.
ALTER TABLE public.bundle_orders
    ADD COLUMN IF NOT EXISTS commission_earned numeric(12,2);

-- The earnings ledger gains a third source.
ALTER TABLE public.commission_transactions
    DROP CONSTRAINT IF EXISTS commission_transactions_source_check;
ALTER TABLE public.commission_transactions
    ADD CONSTRAINT commission_transactions_source_check
    CHECK (source IN ('airtime', 'utility', 'bundle'));
