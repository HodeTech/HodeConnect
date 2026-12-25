-- Append after staff 003 in the private deployment ledger. API and worker
-- can compare pins, never mint, renew or erase one. Keep all generations.
begin;
set local lock_timeout='5s';
alter table public.hm_message
 add column secondary boolean not null default false,
 add column policy_revision integer,
 add column grant_ref text,
 add column has_copies boolean not null default false;
alter table public.hm_control drop constraint hm_control_action_check,
 add constraint hm_control_action_check check(action in ('pause','resume','revoke','stop'));
create index hm_control_stop on public.hm_control(scope,revision desc) where action='stop';
create table public.hm_binding (
 scope text not null references public.hm_stream(scope),
 generation integer not null check(generation>0),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 registry text not null,
 identity_context text not null,
 identities jsonb not null,
 route text not null,
 after_stop bigint not null default 0,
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
declare checking constant text:='check'; active_mode constant text:='active';
 prior public.hm_binding%rowtype; stopped bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.scope,0));
 select * into prior from public.hm_binding where scope=new.scope order by generation desc limit 1;
 select coalesce(max(revision),0) into stopped from public.hm_control where scope=new.scope and action='stop';
 if new.after_stop<>stopped then raise exception 'Stale stop decision';end if;
 if new.after_stop>0 and new.mode=active_mode and prior.mode=checking and (
    prior.expires<=clock_timestamp() or prior.proposal<>new.proposal or prior.epoch<>new.epoch or prior.identity_context<>new.identity_context
    or prior.pair<>new.pair or exists(select from jsonb_array_elements(new.identities) i
       where not exists(select from public.hm_probe p where p.scope=new.scope and p.generation=prior.generation
       and p.credential=i->>'key' and p.certificate=i->>'certificate' and p.completed between clock_timestamp()-interval '10 minutes' and clock_timestamp()))) then
   raise exception 'Unverified recovery';
 end if;
 if (new.after_stop>coalesce(prior.after_stop,0) and
       (new.epoch<=coalesce(prior.epoch,0) or new.mode<>checking or new.monthly is null))
    or exists(select from jsonb_array_elements(new.identities) i
       join public.hm_control c on c.scope=new.scope and c.credential_id in (i->>'key',i->>'certificate'))
    or (new.after_stop>0 and exists(
      select from public.hm_binding b cross join lateral jsonb_array_elements(b.identities) x
      cross join lateral jsonb_array_elements(new.identities) y
      where b.scope=new.scope and b.after_stop<new.after_stop
      and (x->>'key'=y->>'key' or x->>'certificate'=y->>'certificate'))) then
   raise exception 'Stopped identity';
 end if;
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
create table public.hm_probe(
 scope text not null, generation int not null, credential text not null, certificate text not null,
 id uuid not null default gen_random_uuid(), issued timestamptz not null default clock_timestamp(),
 opened timestamptz, completed timestamptz,
 primary key(scope,id),foreign key(scope,generation) references public.hm_binding(scope,generation)
);
create index hm_probe_latest on public.hm_probe(scope,issued desc);
alter table public.hm_probe enable row level security;
alter table public.hm_probe force row level security;
create policy isolate on public.hm_probe using(scope=current_setting('hodeconnect.scope',true))
 with check(scope=current_setting('hodeconnect.scope',true));
create function public.hm_order_probe() returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if old.completed is not null or clock_timestamp()>=old.issued+interval '2 minutes'
    or old.issued>clock_timestamp() then raise exception 'Stale check'; end if;
 if old.opened is null then
   new.opened:=clock_timestamp();
   new.completed:=null;
 else
   new.opened:=old.opened;
   new.completed:=clock_timestamp();
 end if;
 return new;
end $$;
revoke all on function public.hm_order_probe from public;
create trigger order_probe before update on public.hm_probe for each row execute function public.hm_order_probe();
commit;
