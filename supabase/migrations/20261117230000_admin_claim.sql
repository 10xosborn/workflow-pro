-- The admin claim (P1 sign-in, step 5; PLAN.md sections 3, 7 and 13). Auth calls this hook each
-- time it issues an access token, including on every refresh. It adds `wfp_admin: true` for someone
-- in admin_users and removes the claim otherwise, so a token can't carry one it didn't earn.
-- private.auth_is_admin() still checks admin_users on every call, and needs an aal2 session too.
--
-- The hook never fails a sign-in: on any error it returns the claims without the admin claim
-- (section 7), so a migration that breaks a grant can't stop every sign-in and refresh.
-- It runs as its owner, so supabase_auth_admin needs only `execute`, never admin_users itself.
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(event -> 'claims', '{}'::jsonb) - 'wfp_admin';
begin
  begin
    if exists (select from public.admin_users a where a.profile_id = (event ->> 'user_id')::uuid) then
      v_claims := v_claims || jsonb_build_object('wfp_admin', true);
    end if;
  exception when others then
    null;
  end;
  -- Supabase's hook shape: the event, its claims replaced.
  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

grant usage on schema public to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
