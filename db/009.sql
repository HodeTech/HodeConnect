-- With all processes stopped, run as the owner after 008. Rebind scope
-- lookups in place without changing the table data, grants or object owners.
-- New installations already use this setting. Existing installations run
-- only this forward step, never replay the earlier bootstrap scripts.
begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;
do $$
declare t text;
begin
  foreach t in array array[
    'hm_stream','hm_message','hm_event','hm_suppression','hm_evidence','hm_control',
    'hm_catalog_revision','hm_attempt_receipt','hm_review','hm_key','hm_gate',
    'hm_intake','hm_template_version','hm_template_change'
  ] loop
    execute format('alter policy isolate on public.%I
      using (scope=current_setting(''hodeconnect.scope'',true))
      with check (scope=current_setting(''hodeconnect.scope'',true))',t);
  end loop;
end $$;

-- The view and seven routines are the reviewed 006/007 definitions with
-- the new setting. CREATE OR REPLACE retains privileges and dependencies.
create or replace view public.hm_ledger with (security_barrier=true) as
 select a.scope,a.attempt,a.message_id,a.profile,a.created,a.tariff,a.bytes,a.micros,r.outcome,r.recorded
 from hm_private.attempt a left join hm_private.resolution r using(attempt)
 where a.scope=current_setting('hodeconnect.scope',true);

create or replace function hm_private.pin(category text, limits jsonb) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
declare
 s text := current_setting('hodeconnect.scope',true);
 org text := split_part(s,'/',1)||'/'||split_part(s,'/',4);
 keys text[]; k text; v jsonb; price jsonb := limits->('application/'||s)->'tariff';
begin
 select array_agg(x order by x) into keys from jsonb_object_keys(limits) x;
 if (s<>'' and category in ('accounts','alerts','billing') and cardinality(keys)=5
     and limits ?& array['application/'||s,'organization/'||org,'project/'||org||'/'||split_part(s,'/',2)]
     and exists(select 1 from unnest(keys) b where b='sender/'||org||'/'||right(b,64) and right(b,64) ~ '^[a-f0-9]{64}$')
     and exists(select 1 from unnest(keys) b where b='provider/sink/'||org or b ~ '^provider/ses/[0-9]{12}/[a-z]{2}-[a-z]+-[0-9]+$')
     and price->>'currency'='USD' and price->>'revision' ~ '^[a-z][a-z0-9-]{0,47}$'
     and (price->>'recipientMicros')::int between 1 and 1000000000
     and (price->>'kibMicros')::int between 0 and 1000000000) is not true
 then raise exception 'Invalid capacity binding'; end if;
 foreach k in array keys loop
   v := limits->k;
   if (v->'tariff'=price and (v->>'second')::int between 1 and 10000
       and (v->>'day')::int between 1 and 10000000 and (v->>'concurrent')::int between 1 and 10000
       and (v->>'monthlyMicros')::bigint between 1 and 9007199254740991
       and (v->>'authSlots')::int between 0 and least((v->>'second')::int,(v->>'day')::int,(v->>'concurrent')::int)-1) is not true
   then raise exception 'Invalid capacity policy'; end if;
   insert into hm_private.pool(bucket,policy) values(k,v) on conflict do nothing;
   if not exists(select 1 from hm_private.pool where bucket=k and policy=v)
   then raise exception 'Inconsistent capacity policy'; end if;
 end loop;
 insert into hm_private.dispatch_policy as d values(s,category,keys)
 on conflict(scope,profile) do update set buckets=excluded.buckets where d.buckets<>excluded.buckets;
end $$;

create or replace function public.hm_publish(profiles jsonb, initialize_only boolean default false) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare s text := current_setting('hodeconnect.scope',true); item record;
begin
 if profiles is null or jsonb_typeof(profiles)<>'object' or profiles='{}'
 then raise exception 'Missing dispatch profiles'; end if;
 if initialize_only and exists(select 1 from hm_private.dispatch_policy where scope=s) then return; end if;
 for item in select * from jsonb_each(profiles) order by key loop
   perform hm_private.pin(item.key,item.value);
 end loop;
 delete from hm_private.dispatch_policy where scope=s and not (profiles ? profile);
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
 if (size_bytes between 1 and 131072 and tariff=limits->('application/'||s)->'tariff'
    and cost=(tariff->>'recipientMicros')::bigint+((size_bytes+1023)/1024)*(tariff->>'kibMicros')::bigint) is not true
 then raise exception 'Invalid dispatch cost'; end if;
 -- Only the offline combined role can publish and dispatch with a virtual clock.
 if at_time is null or not isfinite(at_time) or
   (abs(extract(epoch from clock_timestamp()-at_time))>2 and not has_function_privilege(
      coalesce(nullif(current_setting('role'),'none'),session_user::text),
      'public.hm_publish(jsonb,boolean)','EXECUTE'))
 then raise exception 'Invalid dispatch time'; end if;
 perform 1 from public.hm_message m where m.scope=s and m.id=msg and profile=category
   and state in ('queued','scheduled','retry_wait') and due<=at_time and deadline>at_time
   and not content_revoked and payload is not null for update;
 if not found or exists(select 1 from hm_private.attempt a left join hm_private.resolution r using(attempt)
   where a.scope=s and a.message_id=msg and r.attempt is null)
 then raise exception 'Invalid dispatch attempt'; end if;
 foreach k in array keys loop
   select * into strict p from hm_private.pool where bucket=k for update;
   if p.policy <> limits->k then raise exception 'Changed capacity policy'; end if;
   headroom := case when category='accounts' then 0 else (p.policy->>'authSlots')::int end;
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

create or replace function public.hm_resolve(s text,id text,decision text,at_time timestamptz) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare a hm_private.attempt; k text; prior text;
begin
 if s is distinct from current_setting('hodeconnect.scope',true) then raise exception 'Invalid scope'; end if;
 if decision='release' and not has_function_privilege(
    coalesce(nullif(current_setting('role'),'none'),session_user::text),
    'public.hm_reserve(text,text,text,text,timestamptz,jsonb,jsonb,integer,bigint)','EXECUTE')
 then raise exception 'Only dispatch may release'; end if;
 select * into strict a from hm_private.attempt where attempt=id and scope=s;
 insert into hm_private.resolution values(id,decision,at_time) on conflict do nothing;
 if not found then
   select outcome into strict prior from hm_private.resolution where attempt=id;
   return prior;
 end if;
 foreach k in array a.buckets loop
   update hm_private.pool set held=held-a.micros,outstanding=outstanding-1 where bucket=k;
   if decision='debit' then
     insert into hm_private.monthly as m values(k,date_trunc('month',a.created at time zone 'UTC')::date,a.micros)
     on conflict(bucket,period) do update set spent=m.spent+excluded.spent;
   end if;
 end loop;
 return decision;
end $$;

create or replace function public.hm_lease(generation int, binding text, until_time timestamptz, allow_send boolean)
returns public.hm_gate language plpgsql security definer set search_path=pg_catalog as $$
declare s text := current_setting('hodeconnect.scope'); result public.hm_gate;
begin
 if s='' or binding !~ '^[a-f0-9]{64}$' or allow_send is null then raise exception 'Invalid lease'; end if;
 perform pg_advisory_xact_lock(hashtextextended(s,0));
 if allow_send then
   insert into public.hm_gate(scope,epoch,route,valid_until,enabled)
    values(s,generation,binding,until_time,true)
    on conflict(scope) do update set epoch=excluded.epoch,route=excluded.route,
      valid_until=excluded.valid_until,enabled=true returning * into result;
 else
   update public.hm_gate set enabled=false,valid_until=clock_timestamp()
    where scope=s and epoch=generation and route=binding returning * into strict result;
 end if;
 return result;
end $$;

create or replace function public.hm_policies(expected jsonb) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select (select count(*) from hm_private.dispatch_policy where scope=current_setting('hodeconnect.scope',true))=count(*)
   and coalesce(bool_and(
   d.buckets is not distinct from array(select jsonb_object_keys(profile.value) order by 1)
   and not exists(select 1 from jsonb_each(profile.value) e left join hm_private.pool p on p.bucket=e.key
     where p.policy is distinct from e.value)),false)
 from jsonb_each(expected) profile left join hm_private.dispatch_policy d
   on d.scope=current_setting('hodeconnect.scope',true) and d.profile=profile.key
$$;

create or replace function public.hm_window() returns table(ledger jsonb,daily int,limits jsonb,opening bigint)
language sql stable security definer set search_path=pg_catalog as $$
 with args as (
  select current_setting('hodeconnect.scope',true) s,
    'application/'||current_setting('hodeconnect.scope',true) k,
    date_trunc('month',statement_timestamp() at time zone 'UTC')::date period,
    statement_timestamp()-interval '24 hours' boundary
 ), ranges as (
  select *,date_trunc('hour',boundary,'UTC')+interval '1 hour' edge from args
 ), totals as (
  select coalesce(p.held,0) held,coalesce(p.outstanding,0) opened,
    coalesce(d.attempts,0) debits,coalesce(d.micros,0) spent,
    coalesce(r.attempts,0) releases,coalesce(r.micros,0) released,
    coalesce(m.spent,0) billed, coalesce(o.spent,0) imported, p.policy, q.*
  from ranges q left join hm_private.pool p on p.bucket=q.k
  left join hm_private.opening o on o.bucket=q.k and o.period=q.period
  left join hm_private.monthly m on m.bucket=q.k and m.period=q.period
  left join hm_private.totals d on d.scope=q.s and d.period=q.period and d.outcome='debit'
  left join hm_private.totals r on r.scope=q.s and r.period=q.period and r.outcome='release'
 )
 select case when spent=billed and policy#>>'{tariff,currency}'='USD'
   and imported+held+spent+released<=9007199254740991
   and not exists(select 1 from hm_private.attempt a where a.scope=t.s and a.created>(select clock_timestamp()))
   then jsonb_build_object(
     'held',jsonb_build_object('attempts',opened,'micros',held),
     'debit',jsonb_build_object('attempts',debits,'micros',spent),
     'release',jsonb_build_object('attempts',releases,'micros',released)) end,
  (coalesce((select sum(h.total) from hm_private.hourly h where h.bucket=t.k and h.hour_start>=t.edge),0)
    +(select count(*) from hm_private.usage u where u.bucket=t.k and u.created>t.boundary and u.created<t.edge))::int, policy, imported
 from totals t
$$;

commit;
