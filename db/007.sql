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
 scope text primary key references public.hm_stream, route text not null,
 epoch integer not null check(epoch>0), healthy boolean not null, checked timestamptz not null default clock_timestamp()
);
do $$
declare t text;
begin
 foreach t in array array['hm_gate','hm_key','hm_intake'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('alter table public.%I force row level security',t);
  execute format('create policy isolate on public.%I using (scope = current_setting(''hodemail.scope'',true)) with check(scope=current_setting(''hodemail.scope'',true))',t);
 end loop;
end $$;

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
 if cardinality(domains)<>2 then raise exception 'Missing shared trust group'; end if;
 for d in select distinct unnest(domains) order by 1 loop
   insert into hm_private.trust_group values(d,verifier_value) on conflict do nothing;
   if not exists(select 1 from hm_private.trust_group where domain=d and verifier=verifier_value)
     then raise exception 'Shared safety key mismatch'; end if;
 end loop;
end $$;
create function public.hm_check(tags text[]) returns boolean
language sql security definer set search_path=pg_catalog as $$ select public.hm_safety(tags,false) $$;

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
