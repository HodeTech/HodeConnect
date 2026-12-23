-- Drain legacy dispatches before the cutover. Run as a trusted migration owner.
begin;
-- Owner-only validation under an exclusive lock. No concurrent writer can
-- insert a legacy attempt during the check. FORCE returns even on rollback.
lock table public.hm_message in access exclusive mode;
alter table public.hm_message no force row level security;
set local row_security=off;
do $$ begin
  if exists (select 1 from public.hm_message where state in ('dispatching','unknown','submitted','delayed')) then
    raise exception 'Reconcile outstanding provider attempts before applying 006';
  end if;
end $$;
alter table public.hm_message force row level security;
alter table public.hm_evidence add column attempt text;
-- Existing scopes need the owner-only reconciliation in docs/engineering/delivery.md
-- after 006 commits and before startup. The default does not select a safety policy.
alter table public.hm_stream add column safety boolean not null default false;
alter table public.hm_message add column content_revoked boolean not null default false;
alter table public.hm_message add column safety_tags text[] not null default '{}';

-- Shared counters have no runtime table grants. Narrow functions run as owner.
create schema hm_private;
revoke all on schema hm_private from public;
create table hm_private.restriction (
  tag text primary key, recorded timestamptz not null default clock_timestamp()
);
create table hm_private.pool (
  bucket text primary key, policy jsonb not null, held bigint not null default 0 check(held>=0),
  outstanding int not null default 0 check(outstanding>=0)
);
-- Imported spend has no corresponding HodeConnect attempt.
create table hm_private.opening (
  bucket text not null, period date not null check(extract(day from period)=1),
  spent bigint not null check(spent>=0), primary key(bucket,period)
);
create table hm_private.dispatch_policy (
  scope text not null, profile text not null, buckets text[] not null,
  primary key(scope,profile)
);
create table hm_private.monthly (
  bucket text not null, period date not null, spent bigint not null check(spent>=0),
  primary key(bucket,period)
);
create table hm_private.attempt (
  scope text not null, attempt text primary key, message_id text not null, profile text not null,
  created timestamptz not null, buckets text[] not null, tariff jsonb not null,
  bytes integer not null check(bytes>0), micros bigint not null check(micros>0)
);
create index hm_attempt_scope on hm_private.attempt(scope,created);
create index hm_attempt_message on hm_private.attempt(scope,message_id);
create table hm_private.usage (
  bucket text not null, created timestamptz not null, attempt text not null,
  primary key(bucket,created,attempt)
);
create table hm_private.hourly (
  bucket text not null, hour_start timestamptz not null, total bigint not null,
  primary key(bucket,hour_start)
);
create table hm_private.resolution (
  attempt text primary key references hm_private.attempt, outcome text not null check(outcome in ('debit','release')),
  recorded timestamptz not null
);
create view public.hm_ledger with (security_barrier=true) as
 select a.scope,a.attempt,a.message_id,a.profile,a.created,a.tariff,a.bytes,a.micros,r.outcome,r.recorded
 from hm_private.attempt a left join hm_private.resolution r using(attempt)
 where a.scope=current_setting('hodeconnect.scope',true);

create table public.hm_attempt_receipt (
 scope text not null, attempt text not null, route text not null, receipt_hash text not null,
 primary key(scope,attempt),unique(scope,route,receipt_hash)
);
alter table public.hm_attempt_receipt enable row level security;
alter table public.hm_attempt_receipt force row level security;
create policy isolate on public.hm_attempt_receipt using(scope=current_setting('hodeconnect.scope',true))
 with check(scope=current_setting('hodeconnect.scope',true));

create table public.hm_review (
 scope text not null, attempt text not null, reason text not null check(reason in ('terminal','settlement','receipt','event')),
 recorded timestamptz not null default clock_timestamp(), primary key(scope,attempt,reason)
);
alter table public.hm_review enable row level security;
alter table public.hm_review force row level security;
create policy isolate on public.hm_review using(scope=current_setting('hodeconnect.scope',true))
 with check(scope=current_setting('hodeconnect.scope',true));

-- No business keys or recipient addresses in the shared deny set. Lock in
-- sorted order before the membership query, so an earlier complaint is visible.
create function public.hm_safety(tags text[], deny boolean) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare k text;
begin
 if cardinality(tags)>3 then raise exception 'Invalid safety domain'; end if;
 for k in select distinct unnest(tags) order by 1 loop
   perform pg_advisory_xact_lock(hashtextextended(k, 1));
 end loop;
 if deny then
   insert into hm_private.restriction(tag) select unnest(tags) on conflict do nothing;
 end if;
 return exists(select 1 from hm_private.restriction where tag=any(tags));
end $$;

-- Only the trusted registry publisher can pin ceilings and bind a profile.
create function hm_private.pin(category text, limits jsonb) returns void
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

revoke all on function hm_private.pin from public;

-- Publish the complete enabled profile set under the application stream lock.
-- Retain historical pools and their balances when a sender is withdrawn.
create function public.hm_publish(profiles jsonb, initialize_only boolean default false) returns void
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

-- Acquire all applicable counters before reading the clock and deciding.
create function public.hm_lock_limits(limits jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare k text; stored jsonb;
begin
 for k in select jsonb_object_keys(limits) order by 1 loop
   -- Dispatch can lock only existing policies.
   select policy into strict stored from hm_private.pool where bucket=k for update;
   if stored<>limits->k then raise exception 'Inconsistent capacity policy'; end if;
 end loop;
end $$;

create function public.hm_reserve(s text, id text, msg text, category text, at_time timestamptz,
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

create function public.hm_resolve(s text,id text,decision text,at_time timestamptz) returns text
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
revoke all on function public.hm_publish, public.hm_safety, public.hm_lock_limits, public.hm_reserve, public.hm_resolve from public;
commit;
