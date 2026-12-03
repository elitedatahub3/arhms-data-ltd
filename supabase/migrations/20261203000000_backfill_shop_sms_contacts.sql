-- One-off catch-up for Customer SMS lists.
--
-- New buyers are now added to the shop's list when they order. This adds the
-- buyers who ordered before that and were never imported. Numbers already on a
-- list keep their name and opt-out. Safe to run more than once.

INSERT INTO public.sms_contacts (account_id, phone, source)
SELECT DISTINCT b.account_id, b.phone, 'order'
  FROM (
        SELECT a.id AS account_id,
               regexp_replace(regexp_replace(o.guest_phone, '[\s+-]', '', 'g'), '^0(\d{9})$', '233\1') AS phone
          FROM public.sms_accounts a
          JOIN public.shop_profiles s ON s.owner_id = a.user_id
          JOIN public.shop_orders   o ON o.shop_id  = s.id
         WHERE a.scope = 'shop'
           AND o.guest_phone IS NOT NULL
       ) b
 WHERE b.phone ~ '^233\d{9}$'
ON CONFLICT (account_id, phone) DO NOTHING;
