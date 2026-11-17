-- wfp_refuse (PLAN.md, section 2, item 8): every refusal is PostgREST's custom error, so the
-- response carries the HTTP status and a JSON body with the stable code, and the caller's
-- x-request-id comes back with it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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

select * from finish();
rollback;
