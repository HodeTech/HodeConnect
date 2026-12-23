-- Keep the deployment identity distinct from the service logins.
begin;
alter table public.hm_stream add column payload_version int not null default 0;
alter table public.hm_message add column payload_version int not null default 0;
create index hm_pending_keys on public.hm_message(scope,payload_version,id) where payload is not null;
create table public.hm_key (
 scope text not null references public.hm_stream, version int not null check(version>0),
 verifier text not null, primary key(scope,version)
);
create table public.hm_gate (
 scope text primary key references public.hm_stream, epoch integer not null check(epoch>0),
 route text not null, valid_until timestamptz not null, enabled boolean not null default false
);
create table public.hm_intake (
 scope text not null references public.hm_stream, route text not null, primary key(scope,route),
 epoch integer not null check(epoch>0), healthy boolean not null, checked timestamptz not null default clock_timestamp()
);
do $$
declare t text;
begin
 foreach t in array array['hm_gate','hm_key','hm_intake'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('alter table public.%I force row level security',t);
  execute format('create policy isolate on public.%I using (scope = current_setting(''hodeconnect.scope'',true)) with check(scope=current_setting(''hodeconnect.scope'',true))',t);
 end loop;
end $$;

-- Cancellation and intake may clear ciphertext only as part of their state
-- transition. The worker's cleanup grant is limited to eligible records.
create function hm_private.guard_message() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if tg_op='DELETE' then
   if current_user='hm_worker' and (old.admitted>clock_timestamp()-interval '720 hours'
     or old.state not in ('delivered','bounced','complained','suppressed','failed','expired','cancelled'))
   then raise exception 'Message retention still active'; end if;
   return old;
 end if;
 if current_user in ('hm_api','hm_inbox') and
    (new.payload is not null or (current_user='hm_api' and new.state<>'cancelled')
     or (current_user='hm_inbox' and new.state not in
       ('unknown','delivered','delayed','submitted','failed','bounced','complained','suppressed')))
 then raise exception 'Invalid payload transition'; end if;
 return new;
end $$;
revoke all on function hm_private.guard_message from public;
create trigger guard_message before update of payload, state or delete on public.hm_message
 for each row execute function hm_private.guard_message();

-- Only the platform controller may renew a route lease. Its exclusive policy
-- lock orders revocation against the final dispatch checks.
create function public.hm_order_gate() returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.scope,0));
 if tg_op='UPDATE' and (new.scope<>old.scope or new.epoch<old.epoch
   or (new.epoch=old.epoch and (new.route<>old.route or (not old.enabled and new.enabled) or (new.enabled and old.valid_until<=clock_timestamp()))))
 then raise exception 'Advance the dispatch epoch'; end if;
 if new.valid_until>clock_timestamp()+interval '5 minutes' then raise exception 'Route verification is stale'; end if;
 return new;
end $$;
create trigger order_gate before insert or update on public.hm_gate
 for each row execute function public.hm_order_gate();
-- The controller always acquires the policy lock before touching the row.
-- This also orders a direct stop against a concurrent insert-on-conflict.
create function public.hm_lease(generation int, binding text, until_time timestamptz, allow_send boolean)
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
revoke all on function public.hm_lease from public;

create function public.hm_intake_time() returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.scope,0));
 if tg_op='UPDATE' and (new.scope<>old.scope or new.epoch<old.epoch)
 then raise exception 'Stale intake'; end if;
 new.checked:=clock_timestamp();
 return new;
end $$;
create trigger intake_time before insert or update on public.hm_intake
 for each row execute function public.hm_intake_time();

create table hm_private.trust_group(domain text primary key, verifier text not null);
create function public.hm_trust(domains text[], verifier_value text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare d text;
begin
 if cardinality(domains) is distinct from 2 then raise exception 'Missing shared trust group'; end if;
 for d in select distinct unnest(domains) order by 1 loop
   insert into hm_private.trust_group values(d,verifier_value) on conflict do nothing;
   if not exists(select 1 from hm_private.trust_group where domain=d and verifier=verifier_value)
     then raise exception 'Shared safety key mismatch'; end if;
 end loop;
end $$;
create function public.hm_check(tags text[]) returns boolean
language sql security definer set search_path=pg_catalog as $$ select public.hm_safety(tags,false) $$;

-- Keep settled totals by original dispatch month. Late proof updates its
-- original period. Unsettled amounts already live in the application pool.
create table hm_private.totals (
 scope text not null, period date not null, outcome text not null,
 attempts bigint not null, micros numeric not null,
 primary key(scope,period,outcome)
);
lock table hm_private.resolution in share row exclusive mode;
insert into hm_private.totals
 select a.scope,date_trunc('month',a.created at time zone 'UTC')::date,r.outcome,count(*),sum(a.micros)
 from hm_private.resolution r join hm_private.attempt a using(attempt) group by 1,2,3;
create function hm_private.tally() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 insert into hm_private.totals as t
 select a.scope,date_trunc('month',a.created at time zone 'UTC')::date,new.outcome,1,a.micros
 from hm_private.attempt a where a.attempt=new.attempt
 on conflict(scope,period,outcome) do update set attempts=t.attempts+1,micros=t.micros+excluded.micros;
 return new;
end $$;
create trigger tally after insert on hm_private.resolution for each row execute function hm_private.tally();

create function public.hm_policies(expected jsonb) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select (select count(*) from hm_private.dispatch_policy where scope=current_setting('hodeconnect.scope',true))=count(*)
   and coalesce(bool_and(
   d.buckets is not distinct from array(select jsonb_object_keys(profile.value) order by 1)
   and not exists(select 1 from jsonb_each(profile.value) e left join hm_private.pool p on p.bucket=e.key
     where p.policy is distinct from e.value)),false)
 from jsonb_each(expected) profile left join hm_private.dispatch_policy d
   on d.scope=current_setting('hodeconnect.scope',true) and d.profile=profile.key
$$;
revoke all on function public.hm_policies, public.hm_order_gate, public.hm_intake_time, hm_private.tally from public;

-- No caller-supplied scope or arbitrary bucket. Use the query snapshot for
-- counts, cost, completeness and the UTC reporting boundary.
create function public.hm_window() returns table(ledger jsonb,daily int,limits jsonb,opening bigint)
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
revoke all on function public.hm_window from public;

create index hm_usage_cleanup on hm_private.usage(created);
create index hm_hourly_cleanup on hm_private.hourly(hour_start);
create function public.hm_prune_usage() returns int
language plpgsql security definer set search_path=pg_catalog as $$
declare n int;
begin
 with page as (select ctid from hm_private.usage where created<statement_timestamp()-interval '48 hours'
   order by created limit 2000 for update skip locked)
 delete from hm_private.usage u using page where u.ctid=page.ctid;
 get diagnostics n=row_count;
 with page as (select ctid from hm_private.hourly where hour_start<statement_timestamp()-interval '49 hours'
   order by hour_start limit 100 for update skip locked)
 delete from hm_private.hourly u using page where u.ctid=page.ctid;
 return n;
end $$;
revoke all on function public.hm_check, public.hm_trust, public.hm_prune_usage from public;
commit;
