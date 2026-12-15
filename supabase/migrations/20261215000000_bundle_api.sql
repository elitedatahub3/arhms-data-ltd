-- Standard Bundles on the public v2 API.
--
-- api_idempotency_key: the partner's own `reference`, unique per user (the same
-- contract as utility_orders). reference_code stays OUR BNDL- code, because the
-- dispatcher sends it to KingFlexy/Datagod as their idempotency reference and two
-- partners must be free to both send "order_001".
--
-- api_webhook_sent_at: claimed by /api/cron/api-order-webhooks before it delivers
-- bundle.completed / bundle.refunded, exactly as on orders and afa_orders.

ALTER TABLE public.bundle_orders
    ADD COLUMN IF NOT EXISTS api_idempotency_key text,
    ADD COLUMN IF NOT EXISTS api_webhook_sent_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS bundle_orders_user_api_idem_idx
    ON public.bundle_orders (user_id, api_idempotency_key)
    WHERE api_idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS bundle_orders_api_webhook_pending_idx
    ON public.bundle_orders (updated_at)
    WHERE api_key_id IS NOT NULL AND api_webhook_sent_at IS NULL;

-- Ships closed. An admin opens it from /admin/standard-bundles.
INSERT INTO public.admin_settings (key, value) VALUES ('bundles_api_enabled', 'false')
ON CONFLICT (key) DO NOTHING;
