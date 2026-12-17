-- ============================================================
-- Index the supplier tracking table by order
--
-- mtn_fulfillment_tracking is looked up by order_id everywhere, but timings on
-- 2026-12-17 (46,000 rows) showed every lookup reading the whole table. The
-- admin fulfilment page took 4-5 seconds per 500 orders and finally stopped
-- loading, showing "0 orders" on a day with more than 1,000.
--
-- Safe to run more than once. Changes no data.
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_mtn_fulfillment_tracking_order_id
    ON public.mtn_fulfillment_tracking (order_id);
