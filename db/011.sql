-- Append after staff 003 in the private deployment ledger. API and worker
-- can compare pins, never mint, renew or erase one. Keep all generations.
begin;
alter table public.hm_message
 add column secondary boolean not null default false,
 add column policy_revision integer,
 add column grant_ref text,
 add column has_copies boolean not null default false;
create table public.hm_binding (
 scope text not null references public.hm_stream(scope),
 generation integer not null check(generation>0),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 monthly bigint check(monthly>0),
 authority text not null check(authority ~ '^[0-9a-f]{64}$'),
 pair text not null check(pair ~ '^[0-9a-f]{64}$'),
 epoch integer not null check(epoch>0),
 revision integer not null check(revision>0),
 proposal text not null check(proposal ~ '^[0-9a-f]{64}$'),
 expires timestamptz not null,
 mode text not null check(mode in ('check','active')),
 recorded timestamptz not null default clock_timestamp(),
 primary key(scope,generation),unique(scope,digest)
);
create index hm_binding_pair on public.hm_binding(scope,pair);
alter table public.hm_binding enable row level security;
alter table public.hm_binding force row level security;
create policy isolate on public.hm_binding using (scope=current_setting('hodeconnect.scope',true))
 with check (scope=current_setting('hodeconnect.scope',true));
create function public.hm_order_binding() returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
declare prior public.hm_binding%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.scope,0));
 select * into prior from public.hm_binding where scope=new.scope order by generation desc limit 1;
 if new.generation<>coalesce(prior.generation,0)+1
    or new.epoch<prior.epoch or new.revision<prior.revision
    or (new.revision=prior.revision and new.proposal<>prior.proposal)
    or (new.pair is distinct from prior.pair and exists(select from public.hm_binding where scope=new.scope and pair=new.pair))
    or new.expires<=clock_timestamp() or new.expires>clock_timestamp()+interval '24 hours' then
  raise exception 'Stale access generation';
 end if;
 return new;
end $$;
revoke all on function public.hm_order_binding from public;
create trigger order_binding before insert on public.hm_binding for each row execute function public.hm_order_binding();
create function public.hm_budget() returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select w.opening+(w.ledger#>>'{held,micros}')::bigint+(w.ledger#>>'{debit,micros}')::bigint<b.monthly
 from public.hm_window() w cross join lateral (
 select monthly from public.hm_binding where scope=current_setting('hodeconnect.scope',true)
 order by generation desc limit 1) b
$$;
revoke all on function public.hm_budget from public;
commit;
