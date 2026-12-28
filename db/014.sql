-- Position 18. Stop writers, verify the position 17 backup, then reapply grants.
-- The 013 message and cancellation formats are unchanged.
begin;
set local lock_timeout='5s';
create table public.hm_route (
 scope text references public.hm_stream(scope),
 profile text check(profile ~ '^[a-z][a-z0-9_-]{0,63}$'),
 revision integer check(revision>0),
 target text not null check(target in ('sink','zoho-test','hold')),
 plan jsonb not null check(jsonb_typeof(plan)='object'),
 operation uuid not null, actor text not null,
 recorded timestamptz not null default clock_timestamp(),
 primary key(scope,profile,revision), unique(scope,operation),
 constraint hm_rehearsal_only check(split_part(scope,'/',4)='development')
);
-- One row per signed request/body pair. No raw metadata, token, headers or address.
create table public.hm_webhook (
 scope text references public.hm_stream(scope),
 request_hash text check(request_hash ~ '^[a-f0-9]{64}$'),
 payload_hash text check(payload_hash ~ '^[a-f0-9]{64}$'),
 received timestamptz not null default clock_timestamp(),
 results text[] not null check(cardinality(results) between 1 and 64 and
   results <@ array['fresh','duplicate','unmatched','invalid','conflict']),
 primary key(scope,request_hash,payload_hash)
);
create index hm_webhook_received on public.hm_webhook(scope,received);
create index hm_route_wait on public.hm_message(scope,changed)
 where v2->>'provider'='zoho-test' and state in ('submitted','unknown','delayed');
-- No message data is exposed to the control login.
create view public.hm_route_health with (security_barrier=true) as
 select exists(select from public.hm_message
   where scope=current_setting('hodeconnect.scope',true)
   and v2->>'provider'='zoho-test' and state in ('submitted','unknown','delayed')
   and changed<=statement_timestamp()-case when state='unknown' then interval '120 seconds' else interval '300 seconds' end
 ) as delayed, (select messaging_pin from public.hm_stream where scope=current_setting('hodeconnect.scope',true)) as policy_pin;
do $$
declare n text;
begin
 foreach n in array array['hm_route','hm_webhook'] loop
  execute format('alter table public.%I enable row level security', n);
  execute format('alter table public.%I force row level security', n);
  execute format('create policy isolate on public.%I using (scope=current_setting(''hodeconnect.scope'',true)) with check (scope=current_setting(''hodeconnect.scope'',true))',n);
 end loop;
end $$;
commit;
