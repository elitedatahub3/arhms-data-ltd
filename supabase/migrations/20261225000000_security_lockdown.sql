-- =====================================================================
-- SECURITY LOCKDOWN (incident 2026-12-21 .. 2026-12-25)
--
-- 1. Any logged-in user could PATCH their own public.users row through
--    the public REST API and set role = 'admin' ("Users can update own
--    profile" had no column limit). Eight fake admins did exactly that.
-- 2. Wallet functions (credit_commission_wallet_balance,
--    credit_shop_wallet_balance, deduct_*, refund_commission_withdrawal…)
--    were SECURITY DEFINER with the default PUBLIC execute grant, so even
--    a visitor with no account could credit or drain any wallet.
-- 3. get_user_transactions_with_balance returned ANY user's history to
--    anyone who passed their id.
--
-- Every write the app makes to these goes through the server's service
-- key, which this migration leaves untouched.
--
-- Safe to run more than once. Run the whole file in the Supabase SQL
-- editor; the final SELECT is an audit report — send its rows back.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. public.users: browsers may read their row, never write it
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.users;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.users FROM PUBLIC, anon, authenticated;

-- Belt and braces: even if a grant or policy comes back later, a direct
-- write from a browser session is refused. SECURITY DEFINER functions and
-- triggers (e.g. handle_new_user) run as their owner and are unaffected.
CREATE OR REPLACE FUNCTION public.guard_users_direct_writes()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF current_user IN ('anon', 'authenticated') THEN
        RAISE EXCEPTION 'public.users can only be changed by the server'
            USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_users_direct_writes ON public.users;
CREATE TRIGGER guard_users_direct_writes
    BEFORE INSERT OR UPDATE OR DELETE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.guard_users_direct_writes();

-- ---------------------------------------------------------------------
-- 2. get_user_transactions_with_balance: own history only
--    The live body is kept as-is (renamed to *_core, server-only); a thin
--    wrapper with the same name and signature checks who is asking.
-- ---------------------------------------------------------------------
DO $$
DECLARE
    v_sig text := 'public.get_user_transactions_with_balance(uuid,integer,integer,text,text,timestamp with time zone,timestamp with time zone)';
    v_core text := 'public.get_user_transactions_with_balance_core(uuid,integer,integer,text,text,timestamp with time zone,timestamp with time zone)';
BEGIN
    IF to_regprocedure(v_core) IS NULL THEN
        IF to_regprocedure(v_sig) IS NULL THEN
            RAISE NOTICE 'get_user_transactions_with_balance with the expected signature not found; skipped';
            RETURN;
        END IF;
        EXECUTE 'ALTER FUNCTION ' || v_sig || ' RENAME TO get_user_transactions_with_balance_core';
    END IF;

    EXECUTE 'REVOKE ALL ON FUNCTION ' || v_core || ' FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_core || ' TO service_role';

END $$;

DROP FUNCTION IF EXISTS public.get_user_transactions_with_balance(uuid,integer,integer,text,text,timestamp with time zone,timestamp with time zone);

CREATE FUNCTION public.get_user_transactions_with_balance(
    p_user_id UUID,
    p_limit INTEGER,
    p_offset INTEGER,
    p_source_filter TEXT DEFAULT 'all',
    p_type_filter TEXT DEFAULT 'all',
    p_start_date TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_end_date TIMESTAMP WITH TIME ZONE DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    amount DECIMAL,
    type TEXT,
    description TEXT,
    reference TEXT,
    source TEXT,
    status TEXT,
    created_at TIMESTAMP WITH TIME ZONE,
    balance_before DECIMAL,
    balance_after DECIMAL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_jwt_role text := current_setting('request.jwt.claims', true)::jsonb ->> 'role';
BEGIN
    -- NB: inside SECURITY DEFINER current_user is the owner, so the caller
    -- is identified only by the request's JWT.
    IF COALESCE(v_jwt_role, '') <> 'service_role'
       AND (auth.uid() IS NULL OR (
            auth.uid() <> p_user_id
            AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'admin')
       ))
    THEN
        RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT c.id, c.amount, c.type, c.description, c.reference, c.source, c.status,
           c.created_at, c.balance_before, c.balance_after
    FROM public.get_user_transactions_with_balance_core(
        p_user_id, p_limit, p_offset, p_source_filter, p_type_filter, p_start_date, p_end_date
    ) AS c;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_transactions_with_balance(uuid,integer,integer,text,text,timestamp with time zone,timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_transactions_with_balance(uuid,integer,integer,text,text,timestamp with time zone,timestamp with time zone) TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. SECURITY DEFINER functions: server-only unless something needs them
--
--    Kept callable by browsers (not touched):
--      * functions used by an RLS policy or a column default
--      * functions called from a SECURITY INVOKER function/trigger
--        (those run as the browser user and would break)
--      * functions that scope themselves with auth.uid()
--      * explicit allow-list below
--    Everything else: EXECUTE revoked from PUBLIC/anon/authenticated and
--    granted to service_role. Every decision is recorded for the audit.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public._security_lockdown_log (
    fn          text PRIMARY KEY,
    decision    text NOT NULL,
    reason      text,
    decided_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public._security_lockdown_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._security_lockdown_log FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    r record;
    v_reason text;
    v_allow text[] := ARRAY[
        'get_user_transactions_with_balance',  -- guarded wrapper above
        'delete_shop_data',                    -- scoped to auth.uid()
        'is_admin'
    ];
    -- Money / admin functions the app only ever calls with the service key.
    -- Locked no matter what the heuristics below say. deduct_wallet_balance
    -- accepts a NEGATIVE amount (= a credit), so this list is not optional.
    v_force text[] := ARRAY[
        'credit_wallet_balance', 'topup_wallet_balance', 'deduct_wallet_balance',
        'admin_credit_wallet',
        'credit_commission_wallet_balance', 'deduct_commission_wallet_balance',
        'refund_commission_withdrawal',
        'credit_shop_wallet_balance', 'deduct_shop_wallet_balance', 'credit_shop_wallet_earning',
        'credit_shop_order_leg', 'credit_lead_margin',
        'add_shop_credits', 'consume_shop_credit',
        'credit_sms_credits', 'debit_sms_credits',
        'approve_sub_withdrawal', 'reject_sub_withdrawal',
        'process_sub_afa_order',
        'finalize_results_checker_sale', 'assign_results_checker_vouchers',
        'release_expired_rc_reservations',
        'adjust_shop_pricing_for_role_change', 'adjust_shop_pricing_for_role_change_v2',
        'review_sms_business',
        'get_admin_dashboard_stats', 'get_wallet_overview', 'get_wallet_stats',
        'get_profit_summary', 'get_profit_timeseries', 'get_shop_owner_stats',
        'get_user_transactions_with_balance_core'
    ];
    v_forced boolean;
BEGIN
    FOR r IN
        SELECT p.oid, p.proname, p.oid::regprocedure::text AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prosecdef
          AND p.prokind = 'f'
          AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
    LOOP
        v_reason := NULL;
        v_forced := r.proname = ANY (v_force);

        IF v_forced THEN
            v_reason := NULL; -- always lock
        ELSIF r.proname = ANY (v_allow) THEN
            v_reason := 'allow-list';
        ELSIF EXISTS (
            SELECT 1 FROM pg_policies pol
            WHERE COALESCE(pol.qual, '') ~* ('\m' || r.proname || '\M')
               OR COALESCE(pol.with_check, '') ~* ('\m' || r.proname || '\M')
        ) THEN
            v_reason := 'used by an RLS policy';
        ELSIF EXISTS (
            SELECT 1 FROM pg_attrdef ad
            WHERE pg_get_expr(ad.adbin, ad.adrelid) ~* ('\m' || r.proname || '\M')
        ) THEN
            v_reason := 'used by a column default';
        ELSIF EXISTS (
            SELECT 1 FROM pg_proc p2
            JOIN pg_namespace n2 ON n2.oid = p2.pronamespace
            WHERE n2.nspname = 'public'
              AND NOT p2.prosecdef
              AND p2.oid <> r.oid
              AND p2.prosrc ~* ('\m' || r.proname || '\M')
        ) THEN
            v_reason := 'called by a SECURITY INVOKER function';
        ELSIF (SELECT prosrc FROM pg_proc WHERE oid = r.oid) ~* 'auth\.uid\(\)' THEN
            v_reason := 'self-scoped with auth.uid()';
        END IF;

        IF v_reason IS NULL THEN
            EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
            INSERT INTO public._security_lockdown_log (fn, decision, reason)
            VALUES (r.sig, 'locked', CASE WHEN v_forced THEN 'must-lock list' ELSE 'server-only' END)
            ON CONFLICT (fn) DO UPDATE SET decision = 'locked',
                reason = CASE WHEN v_forced THEN 'must-lock list' ELSE 'server-only' END, decided_at = now();
        ELSE
            INSERT INTO public._security_lockdown_log (fn, decision, reason)
            VALUES (r.sig, 'kept', v_reason)
            ON CONFLICT (fn) DO UPDATE SET decision = 'kept', reason = v_reason, decided_at = now();
        END IF;
    END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 4. Views are read-only for browsers.
--    data_packages_public and public_admin_settings are simple views, so
--    Postgres made them auto-updatable, and they run as their owner, which
--    skips the base table's RLS: anyone, even with no login, could UPDATE
--    data_packages prices and admin_settings values through them.
-- ---------------------------------------------------------------------
DO $$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT c.oid::regclass::text AS rel
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm')
    LOOP
        EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON %s FROM PUBLIC, anon, authenticated', r.rel);
    END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 5. Orders and API keys are created only by the server.
--    Any customer could INSERT their own orders / airtime / bill / bundle
--    rows, and an api_keys row with status 'active' (skipping admin
--    approval). Every app write to these goes through the service key.
--    afa_orders keeps UPDATE: the admin AFA page sets status from the
--    browser, guarded by the admin RLS policy.
-- ---------------------------------------------------------------------
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['orders', 'airtime_orders', 'utility_orders', 'bundle_orders', 'api_keys']
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM PUBLIC, anon, authenticated', t);
        END IF;
    END LOOP;
    IF to_regclass('public.afa_orders') IS NOT NULL THEN
        REVOKE INSERT, DELETE, TRUNCATE ON public.afa_orders FROM PUBLIC, anon, authenticated;
    END IF;
END $$;

COMMIT;

-- =====================================================================
-- AUDIT REPORT — copy all rows of this result back.
-- =====================================================================
SELECT * FROM (
    -- a) definer functions browsers can still run
    SELECT 'A function still callable' AS kind,
           p.oid::regprocedure::text AS object,
           COALESCE(l.reason, '?') ||
             CASE WHEN has_function_privilege('anon', p.oid, 'EXECUTE') THEN ' | anon' ELSE '' END ||
             CASE WHEN has_function_privilege('authenticated', p.oid, 'EXECUTE') THEN ' | authenticated' ELSE '' END AS detail
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    LEFT JOIN public._security_lockdown_log l ON l.fn = p.oid::regprocedure::text
    WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
      AND (has_function_privilege('anon', p.oid, 'EXECUTE')
           OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))

    UNION ALL
    -- b) write policies open to browsers
    SELECT 'B write policy',
           pol.tablename || ' :: ' || pol.policyname,
           pol.cmd || ' to ' || array_to_string(pol.roles, ',') ||
             ' | using: ' || COALESCE(left(pol.qual, 160), '-') ||
             ' | check: ' || COALESCE(left(pol.with_check, 160), '-')
    FROM pg_policies pol
    WHERE pol.schemaname = 'public'
      AND pol.cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      AND pol.roles && ARRAY['public', 'anon', 'authenticated']::name[]

    UNION ALL
    -- c) tables with RLS switched off that browsers can touch
    SELECT 'C RLS OFF',
           c.relname,
           CASE WHEN has_table_privilege('anon', c.oid, 'SELECT') THEN 'anon can read ' ELSE '' END ||
           CASE WHEN has_table_privilege('authenticated', c.oid, 'UPDATE,INSERT,DELETE') THEN 'authenticated can write' ELSE '' END
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
      AND (has_table_privilege('anon', c.oid, 'SELECT')
           OR has_table_privilege('authenticated', c.oid, 'UPDATE,INSERT,DELETE'))

    UNION ALL
    -- d) what this migration locked
    SELECT 'D locked now', fn, reason
    FROM public._security_lockdown_log WHERE decision = 'locked'
) report
ORDER BY kind, object;
