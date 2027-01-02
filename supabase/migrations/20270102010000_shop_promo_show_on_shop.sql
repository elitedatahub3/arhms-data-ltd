-- =====================================================================
-- Promo codes that show on the shop's normal link
--
-- show_on_shop = true: everyone who opens the shop sees the offer and the
-- reduced prices. false: only people given the code or its link get it.
--
-- Codes that already exist stay private, because their owners made them as
-- private links. New codes show on the shop unless the owner turns it off.
--
-- Run AFTER 20270102000000_shop_promo_codes.sql. Safe to run more than once.
-- =====================================================================

BEGIN;

ALTER TABLE public.shop_promo_codes
    ADD COLUMN IF NOT EXISTS show_on_shop boolean NOT NULL DEFAULT false;
ALTER TABLE public.shop_promo_codes
    ALTER COLUMN show_on_shop SET DEFAULT true;

COMMIT;

NOTIFY pgrst, 'reload schema';
