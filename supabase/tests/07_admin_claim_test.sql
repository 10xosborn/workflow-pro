-- The access-token hook (P1 sign-in, step 5; PLAN.md sections 3 and 7): it adds the admin claim for
-- someone in admin_users, removes a claim nobody earned, never fails, and only Auth may call it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@example.com', now()),
  ('00000000-0000-4000-8000-0000000000a2', 'client.abroad@example.com', now());
insert into public.admin_users (profile_id) values ('00000000-0000-4000-8000-0000000000a1');

-- The event Auth sends: the user's id, and the claims it is about to sign.
create function pg_temp.event(p_user text, p_claims jsonb) returns jsonb
language sql
as $$ select jsonb_build_object('user_id', p_user, 'authentication_method', 'password', 'claims', p_claims) $$;

select is(
  public.custom_access_token_hook(pg_temp.event('00000000-0000-4000-8000-0000000000a1', '{"sub": "00000000-0000-4000-8000-0000000000a1", "aal": "aal2", "role": "authenticated"}')) -> 'claims',
  '{"sub": "00000000-0000-4000-8000-0000000000a1", "aal": "aal2", "role": "authenticated", "wfp_admin": true}'::jsonb,
  'someone in admin_users gets the admin claim, beside the claims Auth already set'
);
select is(
  public.custom_access_token_hook(pg_temp.event('00000000-0000-4000-8000-0000000000a2', '{"sub": "00000000-0000-4000-8000-0000000000a2", "aal": "aal1"}')) -> 'claims',
  '{"sub": "00000000-0000-4000-8000-0000000000a2", "aal": "aal1"}'::jsonb,
  'anyone else gets none'
);
select is(
  public.custom_access_token_hook(pg_temp.event('00000000-0000-4000-8000-0000000000a2', '{"sub": "00000000-0000-4000-8000-0000000000a2", "wfp_admin": true}')) -> 'claims',
  '{"sub": "00000000-0000-4000-8000-0000000000a2"}'::jsonb,
  'an admin claim nobody earned is taken off'
);
select is(
  public.custom_access_token_hook(pg_temp.event('not-a-uuid', '{"sub": "x", "wfp_admin": true}')),
  pg_temp.event('not-a-uuid', '{"sub": "x"}'),
  'a broken event still gets its claims back, without the admin claim, and no error'
);

delete from public.admin_users where profile_id = '00000000-0000-4000-8000-0000000000a1';
select is(
  public.custom_access_token_hook(pg_temp.event('00000000-0000-4000-8000-0000000000a1', '{"sub": "00000000-0000-4000-8000-0000000000a1"}')) -> 'claims' -> 'wfp_admin',
  null::jsonb,
  'a removed admin loses the claim on their next token'
);

select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'), 'Auth may call the hook');
select is(
  array(
    select r from unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_function_privilege(r, 'public.custom_access_token_hook(jsonb)', 'execute')
  ),
  array[]::text[],
  'no Data API role may call it'
);

select * from finish();
rollback;
