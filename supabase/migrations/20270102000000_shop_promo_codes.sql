-- =====================================================================
-- Shop promo codes + win-back SMS audience
--
-- A shop owner (or sub-agent) makes a code; the discount comes out of that
-- seller's own profit and nobody else's. Checkout holds a use with
-- reserve_shop_promo() before the payment prompt goes out, and settlement
-- (lib/shop-order-processor.ts) finds the discount here by payment reference.
--
-- A redemption row is the record of the price a buyer was promised. Settlement
-- honours it whatever its status, so a buyer who pays late still gets their
-- order. NEVER delete rows from shop_promo_redemptions that are under 7 days old.
--
-- Ships OFF: admin_settings.storefront_promo_enabled = false.
-- Safe to run more than once. Run the whole file in the Supabase SQL editor.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.shop_promo_codes (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id            uuid NOT NULL REFERENCES public.shop_profiles(id) ON DELETE CASCADE,
    code               text NOT NULL CHECK (code ~ '^[A-Z0-9]{3,15}$'),
    discount_type      text NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
    discount_value     numeric(10,2) NOT NULL CHECK (discount_value > 0),
    -- Ceiling on a percentage discount, in GHS. NULL = none.
    max_discount       numeric(10,2) CHECK (max_discount IS NULL OR max_discount > 0),
    starts_at          timestamptz,
    ends_at            timestamptz,
    max_uses           integer CHECK (max_uses IS NULL OR max_uses > 0),
    per_customer_limit integer CHECK (per_customer_limit IS NULL OR per_customer_limit > 0),
    -- NULL = every bundle the shop sells.
    package_ids        uuid[],
    is_active          boolean NOT NULL DEFAULT true,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT shop_promo_codes_percent_range CHECK (discount_type <> 'percent' OR discount_value <= 100),
    CONSTRAINT shop_promo_codes_dates CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
);

-- code is stored upper-case (CHECK above), so this is case-insensitive.
CREATE UNIQUE INDEX IF NOT EXISTS shop_promo_codes_shop_code_idx
    ON public.shop_promo_codes (shop_id, code);

CREATE TABLE IF NOT EXISTS public.shop_promo_redemptions (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NO ACTION: a used code is switched off, never deleted. Not RESTRICT, which
    -- would also stop a whole shop from being deleted (shop_id cascades below).
    promo_id       uuid NOT NULL REFERENCES public.shop_promo_codes(id) ON DELETE NO ACTION,
    shop_id        uuid NOT NULL REFERENCES public.shop_profiles(id) ON DELETE CASCADE,
    package_id     uuid NOT NULL,
    reference      text NOT NULL UNIQUE,
    -- 233XXXXXXXXX: the paying number, or the beneficiary when the payer is unknown.
    customer_phone text NOT NULL,
    original_price numeric(10,2) NOT NULL CHECK (original_price > 0),
    discount       numeric(10,2) NOT NULL CHECK (discount > 0 AND discount < original_price),
    status         text NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'used', 'released')),
    expires_at     timestamptz NOT NULL,
    shop_order_id  uuid,
    created_at     timestamptz NOT NULL DEFAULT now(),
    used_at        timestamptz
);

CREATE INDEX IF NOT EXISTS shop_promo_redemptions_promo_idx
    ON public.shop_promo_redemptions (promo_id, status, customer_phone);

-- Server only. No policies on purpose: with RLS on, browsers see nothing.
ALTER TABLE public.shop_promo_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_promo_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_promo_codes, public.shop_promo_redemptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.shop_promo_codes, public.shop_promo_redemptions TO service_role;

-- ---------------------------------------------------------------------
-- Hold one use of a code for a payment that is about to start.
-- The row lock makes two buyers after the last use take turns.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_shop_promo(
    p_promo_id uuid,
    p_reference text,
    p_phone text,
    p_package_id uuid,
    p_original numeric,
    p_discount numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_promo public.shop_promo_codes%ROWTYPE;
    v_taken integer;
    v_mine  integer;
BEGIN
    SELECT * INTO v_promo FROM public.shop_promo_codes WHERE id = p_promo_id FOR UPDATE;

    IF NOT FOUND OR NOT v_promo.is_active THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'inactive');
    END IF;
    IF v_promo.starts_at IS NOT NULL AND v_promo.starts_at > now() THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'not_started');
    END IF;
    IF v_promo.ends_at IS NOT NULL AND v_promo.ends_at <= now() THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'expired');
    END IF;
    IF v_promo.package_ids IS NOT NULL AND NOT (p_package_id = ANY (v_promo.package_ids)) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'wrong_package');
    END IF;

    -- This customer's earlier unpaid attempt must not block the retry.
    UPDATE public.shop_promo_redemptions
       SET status = 'released'
     WHERE promo_id = p_promo_id AND customer_phone = p_phone AND status = 'held';

    IF v_promo.max_uses IS NOT NULL THEN
        SELECT count(*) INTO v_taken FROM public.shop_promo_redemptions
         WHERE promo_id = p_promo_id
           AND (status = 'used' OR (status = 'held' AND expires_at > now()));
        IF v_taken >= v_promo.max_uses THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'used_up');
        END IF;
    END IF;

    IF v_promo.per_customer_limit IS NOT NULL THEN
        SELECT count(*) INTO v_mine FROM public.shop_promo_redemptions
         WHERE promo_id = p_promo_id AND customer_phone = p_phone AND status = 'used';
        IF v_mine >= v_promo.per_customer_limit THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'customer_limit');
        END IF;
    END IF;

    INSERT INTO public.shop_promo_redemptions
        (promo_id, shop_id, package_id, reference, customer_phone, original_price, discount, expires_at)
    VALUES
        (p_promo_id, v_promo.shop_id, p_package_id, p_reference, p_phone, p_original, p_discount,
         now() + interval '15 minutes');

    RETURN jsonb_build_object('ok', true);
END;
$$;

-- ---------------------------------------------------------------------
-- Uses, sales and discount given, per code. One JSON value, so PostgREST's
-- 1000-row cap cannot cut it short.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.shop_promo_stats(p_shop_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(jsonb_object_agg(s.promo_id, s.stats), '{}'::jsonb)
    FROM (
        SELECT r.promo_id,
               jsonb_build_object(
                   'uses', count(*),
                   'customers', count(DISTINCT r.customer_phone),
                   'sales', sum(r.original_price - r.discount),
                   'discount', sum(r.discount)
               ) AS stats
        FROM public.shop_promo_redemptions r
        WHERE r.shop_id = p_shop_id AND r.status = 'used'
        GROUP BY r.promo_id
    ) s;
$$;

-- ---------------------------------------------------------------------
-- Customers who bought from this shop within the last year but not in the last
-- p_days days. Skips opted-out contacts and anyone sent a win-back in 14 days.
-- Returns { total, phones: [233...], sample: [{phone, last_order}] },
-- most recent buyers first, at most 10,000 phones (one campaign's limit).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.shop_quiet_customers(
    p_shop_id uuid,
    p_account_id uuid,
    p_days integer
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH raw AS (
        SELECT regexp_replace(so.guest_phone, '\D', '', 'g') AS digits, so.created_at
        FROM public.shop_orders so
        WHERE so.shop_id = p_shop_id
          AND so.guest_phone IS NOT NULL
          AND so.created_at > now() - interval '365 days'
        UNION ALL
        SELECT regexp_replace(bo.beneficiary_phone, '\D', '', 'g'), bo.created_at
        FROM public.bundle_orders bo
        WHERE bo.shop_id = p_shop_id
          AND bo.payment_status <> 'pending'
          AND bo.created_at > now() - interval '365 days'
    ),
    buyers AS (
        SELECT CASE WHEN digits ~ '^0\d{9}$' THEN '233' || substr(digits, 2) ELSE digits END AS phone,
               max(created_at) AS last_order
        FROM raw
        WHERE digits ~ '^(0\d{9}|233\d{9})$'
        GROUP BY 1
    ),
    quiet AS (
        SELECT b.phone, b.last_order
        FROM buyers b
        WHERE b.last_order < now() - make_interval(days => p_days)
          AND NOT EXISTS (
              SELECT 1 FROM public.sms_contacts c
              WHERE c.account_id = p_account_id AND c.phone = b.phone AND c.opted_out
          )
          AND NOT EXISTS (
              SELECT 1
              FROM public.sms_campaigns k
              JOIN public.sms_messages m ON m.campaign_id = k.id
              WHERE k.account_id = p_account_id
                AND k.reference LIKE 'winback-%'
                AND k.created_at > now() - interval '14 days'
                AND m.recipient = b.phone
                AND m.status NOT IN ('failed', 'rejected')
          )
    ),
    capped AS (
        SELECT phone, last_order FROM quiet ORDER BY last_order DESC, phone LIMIT 10000
    )
    SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM quiet),
        'phones', COALESCE((SELECT jsonb_agg(phone ORDER BY last_order DESC, phone) FROM capped), '[]'::jsonb),
        'sample', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('phone', s.phone, 'last_order', s.last_order) ORDER BY s.last_order DESC, s.phone)
            FROM (SELECT phone, last_order FROM capped ORDER BY last_order DESC, phone LIMIT 5) s
        ), '[]'::jsonb)
    );
$$;

-- Supabase grants EXECUTE on new functions to browser roles by default.
REVOKE ALL ON FUNCTION public.reserve_shop_promo(uuid, text, text, uuid, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shop_promo_stats(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shop_quiet_customers(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_shop_promo(uuid, text, text, uuid, numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.shop_promo_stats(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.shop_quiet_customers(uuid, uuid, integer) TO service_role;

INSERT INTO public.admin_settings (key, value)
VALUES ('storefront_promo_enabled', 'false')
ON CONFLICT (key) DO NOTHING;

COMMIT;
