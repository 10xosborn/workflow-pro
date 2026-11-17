-- wfp_refuse (PLAN.md, section 2, item 8): every refusal is PostgREST's custom error, so the
-- response carries the HTTP status and a JSON body with the stable code, and the caller's
-- x-request-id comes back with it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select throws_ok(
  $$ select private.wfp_refuse('lost_race', 409, '{"state": "approved"}') $$,
  'PGRST',
  null,
  'wfp_refuse raises PostgREST''s custom error'
);

-- What PostgREST reads: the response body from the message, the status and headers from the detail.
create function pg_temp.refusal(p_headers text) returns jsonb
language plpgsql
as $$
declare
  v_message text;
  v_detail text;
begin
  perform set_config('request.headers', p_headers, true);
  perform private.wfp_refuse('lost_race', 409, '{"state": "approved"}');
  return null;
exception when sqlstate 'PGRST' then
  get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
  return jsonb_build_object('body', v_message::jsonb, 'response', v_detail::jsonb);
end;
$$;

select is(pg_temp.refusal('{"x-request-id": "req-7F3K"}') -> 'body' ->> 'code', 'lost_race', 'the body carries the stable code');
select is((pg_temp.refusal('{"x-request-id": "req-7F3K"}') -> 'response' ->> 'status')::integer, 409, 'the response carries the HTTP status');
select is(
  (pg_temp.refusal('{"x-request-id": "req-7F3K"}') -> 'body' ->> 'details')::jsonb,
  '{"params": {"state": "approved"}, "request_id": "req-7F3K"}'::jsonb,
  'the details hold the parameters and the request id'
);
select is(pg_temp.refusal('{"x-request-id": "req-7F3K"}') -> 'response' -> 'headers' ->> 'x-request-id', 'req-7F3K', 'the request id comes back as a header');
select is(pg_temp.refusal('{}') -> 'response' -> 'headers', '{}'::jsonb, 'without a request id, no header is added');

-- PostgREST reads code, message and details as strings, the status as a number and each header as
-- a string; anything else turns every refusal into its own PGRST121 error.
select is(
  (
    select jsonb_build_array(
      jsonb_typeof(r -> 'body' -> 'code'),
      jsonb_typeof(r -> 'body' -> 'message'),
      jsonb_typeof(r -> 'body' -> 'details'),
      jsonb_typeof(r -> 'response' -> 'status'),
      jsonb_typeof(r -> 'response' -> 'headers' -> 'x-request-id')
    )
    from pg_temp.refusal('{"x-request-id": "req-7F3K"}') as r
  ),
  '["string", "string", "string", "number", "string"]'::jsonb,
  'the body and the response have the types PostgREST reads'
);

-- A request id that isn't a plain short id is left out, and headers that aren't JSON don't stop
-- the refusal.
select is(pg_temp.refusal('{"x-request-id": "bad id"}') -> 'response' -> 'headers', '{}'::jsonb, 'a request id that is not a plain short id is not echoed');
select is(pg_temp.refusal('not json') -> 'body' ->> 'code', 'lost_race', 'request headers that are not JSON still give the refusal');

-- A refusal without a code, or with a status that isn't an error, is the caller's bug: it fails
-- loudly instead.
select throws_ok($$ select private.wfp_refuse(null, 400) $$, 'P0001', null, 'a refusal needs a code');
select throws_ok($$ select private.wfp_refuse('lost_race', 200) $$, 'P0001', null, 'a refusal needs a 4xx or 5xx status');

select * from finish();
rollback;
