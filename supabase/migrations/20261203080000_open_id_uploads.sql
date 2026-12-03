-- ID uploads open (the owner's answer of 3 Dec 2026). The privacy notice and the terms of use are
-- approved and the data-protection steps are done (slice 1.3's build sheet, "What only the owner can
-- do"; PLAN.md section 13's B5), so the switch that kept uploads closed on the hosted projects turns
-- on. The app reads it through public_settings(), so the verification step and the documents screen
-- open without an app update.
update public.settings set value = 'true'::jsonb where key = 'id_uploads_open';
