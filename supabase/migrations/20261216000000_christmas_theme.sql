-- ============================================================
-- Christmas theme
--
-- One admin switch (admin_settings.christmas_theme_enabled) decorates the
-- homepage, every dashboard and every storefront with snow, Santa hats, icicles
-- and a Season's Greetings badge. Flipped in /admin/settings → Homepage Mode.
--
-- The key is read server-side with the service role (lib/public-config.ts,
-- app/shop/[shopSlug]/page.tsx, /api/admin-settings), so the
-- public_admin_settings view does NOT need to change.
--
-- shop_profiles.christmas_decor lets an owner opt their own storefront out.
-- Default true: when the admin switch is on, every shop is decorated unless the
-- owner turns it off in Shop Setup. Until this migration runs the storefront
-- reads the column in its own query and treats a missing column as "decorate",
-- and the Shop Setup toggle reports that it is unavailable.
-- ============================================================

INSERT INTO public.admin_settings (key, value) VALUES
    ('christmas_theme_enabled', 'false')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.shop_profiles
    ADD COLUMN IF NOT EXISTS christmas_decor boolean NOT NULL DEFAULT true;
