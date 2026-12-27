-- Position 19. Stop all writers and verify the position 18 backup first.
begin;
set local lock_timeout='5s';
alter table public.hm_route drop constraint hm_rehearsal_only,
 drop constraint hm_route_profile_check, drop constraint hm_route_target_check,
 add constraint hm_route_kind check (
  (profile='@' and target='providers' and split_part(scope,'/',4) in ('development','production'))
  or (profile ~ '^[a-z][a-z0-9_-]{0,63}$' and target in ('sink','zoho-test','hold')
      and split_part(scope,'/',4)='development'));
drop index public.hm_route_wait;
create index hm_sender_trace on public.hm_message(scope,(coalesce(v2->>'slot',v2->>'originSlot')),admitted desc,id desc)
 where v2 is not null;
create index hm_webhook_review on public.hm_webhook(scope)
 where results && array['invalid','unmatched','conflict'];
create or replace view public.hm_usage_message with (security_barrier=true) as
 select scope,id,state,admitted,profile,template_id,template_version,sink_delivery,
 v2 - array['capacity','assets','slot','originSlot'] as v2 from public.hm_message
 where scope=current_setting('hodeconnect.scope',true);
create index hm_zoho_wait on public.hm_message(scope,changed)
 where v2->>'provider' in ('zoho','zoho-test') and state in ('submitted','unknown','delayed');
create index hm_recent_probes on public.hm_message(scope,admitted desc) where v2->>'probe'='true';
-- Only the last TLS sample is retained. It is diagnostic, never permission to send.
create table hm_private.provider_tls (
 scope text primary key references public.hm_stream(scope),
 epoch int not null, pin text not null, checked timestamptz not null,
 ses boolean not null, zoho boolean
);
create function public.hm_record_tls(s text, generation int, policy text, ses_ok boolean, zoho_ok boolean)
returns void language sql security definer set search_path=pg_catalog as $$
 insert into hm_private.provider_tls (scope,epoch,pin,checked,ses,zoho)
 select s,generation,policy,statement_timestamp(),ses_ok,zoho_ok
 from public.hm_stream st join public.hm_gate g using(scope)
 where s=current_setting('hodeconnect.scope',true) and st.scope=s
  and st.messaging_pin=policy and g.epoch=generation and g.enabled and g.valid_until>statement_timestamp()
 on conflict(scope) do update set epoch=excluded.epoch, pin=excluded.pin, checked=excluded.checked,
   ses=excluded.ses, zoho=excluded.zoho
 where provider_tls.epoch<=excluded.epoch and provider_tls.checked<=excluded.checked;
$$;
revoke all on function public.hm_record_tls(text,int,text,boolean,boolean) from public;

create or replace view public.hm_route_health with (security_barrier=true) as
 select exists(select from public.hm_message
   where scope=current_setting('hodeconnect.scope',true)
   and v2->>'provider' in ('zoho','zoho-test') and state in ('submitted','unknown','delayed')
   and changed<=statement_timestamp()-case when state='unknown' then interval '120 seconds' else interval '300 seconds' end
 ) as delayed, s.messaging_pin as policy_pin,
 exists(select from public.hm_gate g join public.hm_intake i using(scope,epoch)
   join public.hm_intake base on base.scope=g.scope and base.epoch=g.epoch and base.route=g.route
   where g.scope=s.scope and g.enabled and g.valid_until>statement_timestamp()
   and base.healthy and base.checked between statement_timestamp()-interval '30 seconds' and statement_timestamp()
   and i.route='zoho/'||s.messaging_pin and i.healthy
   and i.checked between statement_timestamp()-interval '30 seconds' and statement_timestamp()) as zoho_ready, t.checked as tls_at, t.ses as ses_tls, t.zoho as zoho_tls
 from public.hm_stream s
 left join public.hm_gate g on g.scope=s.scope and g.enabled and g.valid_until>statement_timestamp()
 left join hm_private.provider_tls t on t.scope=s.scope and t.epoch=g.epoch and t.pin=s.messaging_pin
  and t.checked between statement_timestamp()-interval '90 seconds' and statement_timestamp()
 where s.scope=current_setting('hodeconnect.scope',true);

-- The four shared pools keep their original policy, including their base tariff.
-- Only a dedicated Zoho category can bind the second provider and its price.
create or replace function hm_private.pin(category text, limits jsonb) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
declare
 s text := current_setting('hodeconnect.scope',true);
 org text := split_part(s,'/',1)||'/'||split_part(s,'/',4);
 keys text[]; k text; v jsonb; price jsonb := limits->('application/'||s)->'tariff';
 per_second int; per_day int; concurrent_limit int;
begin
 select array_agg(x order by x) into keys from jsonb_object_keys(limits) x;
 if (s<>'' and (category in ('accounts','alerts','billing') or category ~ '^(zoho-)?v2-(identity|transactional|notification)-[a-f0-9]{64}$') and cardinality(keys)=5
     and limits ?& array['application/'||s,'organization/'||org,'project/'||org||'/'||split_part(s,'/',2)]
     and exists(select 1 from unnest(keys) b where b='sender/'||org||'/'||right(b,64) and right(b,64) ~ '^[a-f0-9]{64}$')
     and exists(select 1 from unnest(keys) b where case when category like 'zoho-%'
       then b ~ '^provider/zoho/[a-f0-9]{64}$'
       else b='provider/sink/'||org or b ~ '^provider/ses/[0-9]{12}/[a-z]{2}-[a-z]+-[0-9]+$' end)
     and price->>'currency'='USD' and price->>'revision' ~ '^[a-z][a-z0-9-]{0,47}$'
     and (price->>'recipientMicros')::int between 1 and 1000000000
     and (price->>'kibMicros')::int between 0 and 1000000000) is not true
 then raise exception 'Invalid capacity binding'; end if;
 foreach k in array keys loop
   v := limits->k;
   if k like 'provider/zoho/%' then
     if (v#>>'{tariff,currency}'='USD' and v#>>'{tariff,revision}' ~ '^[a-z][a-z0-9-]{0,47}$'
        and (v#>>'{tariff,recipientMicros}')::int between 1 and 1000000000
        and (v#>>'{tariff,kibMicros}')::int between 0 and 1000000000) is not true
     then raise exception 'Invalid provider tariff'; end if;
   elsif v->'tariff' is distinct from price then raise exception 'Invalid tariff'; end if;
   per_second := (v->>'second')::int;
   per_day := (v->>'day')::int;
   concurrent_limit := (v->>'concurrent')::int;
   if (per_second between 1 and 10000 and per_day between 1 and 10000000
       and concurrent_limit between 1 and 10000
       and (v->>'monthlyMicros')::bigint between 1 and 9007199254740991
       and (v->>'authSlots')::int between 0 and least(per_second,per_day,concurrent_limit)-1) is not true
   then raise exception 'Invalid capacity policy'; end if;
   insert into hm_private.pool(bucket,policy) values(k,v) on conflict do nothing;
   if not exists(select 1 from hm_private.pool where bucket=k and policy=v)
   then raise exception 'Inconsistent capacity policy'; end if;
 end loop;
 insert into hm_private.dispatch_policy as d values(s,category,keys)
 on conflict(scope,profile) do update set buckets=excluded.buckets where d.buckets<>excluded.buckets;
end $$;

create or replace function public.hm_reserve(s text, id text, msg text, category text, at_time timestamptz,
 limits jsonb, tariff jsonb, size_bytes int, cost bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare
 k text; keys text[]; p hm_private.pool; billed bigint;
 -- Full hours above the boundary plus the partial oldest hour give an exact sliding day.
 boundary timestamptz := at_time-interval '24 hours';
 next_hour timestamptz := date_trunc('hour',boundary,'UTC')+interval '1 hour';
 headroom int; period_start date := date_trunc('month',at_time at time zone 'UTC')::date;
begin
 if s is distinct from current_setting('hodeconnect.scope',true) then raise exception 'Invalid scope'; end if;
 select array_agg(x order by x) into keys from jsonb_object_keys(limits) x;
 if cardinality(keys) is distinct from 5 or not exists(
   select 1 from hm_private.dispatch_policy where scope=s and profile=category and buckets=keys)
 then raise exception 'Invalid capacity binding'; end if;
 if (size_bytes between 1 and 131072 and tariff=limits->(select b from unnest(keys) b where b like 'provider/%')->'tariff'
    and cost=(tariff->>'recipientMicros')::bigint+((size_bytes+1023)/1024)*(tariff->>'kibMicros')::bigint) is not true
 then raise exception 'Invalid dispatch cost'; end if;
 -- Only the offline combined role can publish and dispatch with a virtual clock.
 if at_time is null or not isfinite(at_time) or
   (abs(extract(epoch from clock_timestamp()-at_time))>2 and not has_function_privilege(
      coalesce(nullif(current_setting('role'),'none'),session_user::text),
      'public.hm_publish(jsonb,boolean)','EXECUTE'))
 then raise exception 'Invalid dispatch time'; end if;
 perform 1 from public.hm_message m where m.scope=s and m.id=msg and coalesce(m.v2->>'capacity',m.profile)=category
   and state in ('queued','scheduled','retry_wait') and due<=at_time and deadline>at_time
   and not content_revoked and payload is not null for update;
 if not found or exists(select 1 from hm_private.attempt a left join hm_private.resolution r using(attempt)
   where a.scope=s and a.message_id=msg and r.attempt is null)
 then raise exception 'Invalid dispatch attempt'; end if;
 foreach k in array keys loop
   select * into strict p from hm_private.pool where bucket=k for update;
   if p.policy <> limits->k then raise exception 'Changed capacity policy'; end if;
   headroom := case when category='accounts' or category like 'v2-identity-%' or category like 'zoho-v2-identity-%' then 0 else (p.policy->>'authSlots')::int end;
   select spent into billed from hm_private.monthly where bucket=k and period=period_start;
   billed := coalesce(billed,0)+coalesce((select spent from hm_private.opening where bucket=k and period=period_start),0);
   if p.outstanding >= (p.policy->>'concurrent')::int - headroom
     or billed+p.held+cost > (p.policy->>'monthlyMicros')::bigint
     or exists(select 1 from hm_private.usage where bucket=k and created>at_time-interval '1 second'
       order by created desc offset ((p.policy->>'second')::int-headroom-1) limit 1)
     or (select coalesce(sum(total),0) from hm_private.hourly where bucket=k and hour_start>=next_hour)
       + (select count(*) from hm_private.usage where bucket=k and created>boundary and created<next_hour)
       >= (p.policy->>'day')::int-headroom
     then return false;
   end if;
 end loop;
 insert into hm_private.attempt values(s,id,msg,category,at_time,keys,tariff,size_bytes,cost);
 insert into hm_private.usage select unnest(keys),at_time,id;
 insert into hm_private.hourly as h select unnest(keys),date_trunc('hour',at_time,'UTC'),1
 on conflict(bucket,hour_start) do update set total=h.total+1;
 update hm_private.pool set held=held+cost,outstanding=outstanding+1 where bucket=any(keys);
 return true;
end $$;

-- A separate worker can retire old replay fingerprints without reading
-- webhook data or deleting fresh evidence. The caller cannot choose a cutoff.
create function public.hm_prune_webhooks() returns void
language sql security definer set search_path=pg_catalog as $$
  delete from public.hm_webhook where scope=current_setting('hodeconnect.scope',true)
   and (request_hash,payload_hash) in
    (select request_hash,payload_hash from public.hm_webhook
     where scope=current_setting('hodeconnect.scope',true)
       and received<statement_timestamp()-interval '768 hours'
     order by received limit 1000);
$$;
revoke all on function public.hm_prune_webhooks() from public;

commit;
