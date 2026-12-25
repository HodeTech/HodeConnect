-- Append after staff 003 in the private deployment ledger. API and worker
-- can compare pins, never mint, renew or erase one. Keep all generations.
begin;
create table public.hm_binding (
 scope text not null references public.hm_stream(scope),
 generation integer not null check(generation>0),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 expires timestamptz not null,
 mode text not null check(mode in ('check','active')),
 recorded timestamptz not null default clock_timestamp(),
 primary key(scope,generation),unique(scope,digest)
);
alter table public.hm_binding enable row level security;
alter table public.hm_binding force row level security;
create policy isolate on public.hm_binding using (scope=current_setting('hodeconnect.scope',true))
 with check (scope=current_setting('hodeconnect.scope',true));
create function public.hm_order_binding() returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.scope,0));
 if new.generation<>coalesce((select max(generation) from public.hm_binding where scope=new.scope),0)+1
    or new.expires<=clock_timestamp() or new.expires>clock_timestamp()+interval '24 hours' then
  raise exception 'Stale access generation';
 end if;
 return new;
end $$;
revoke all on function public.hm_order_binding from public;
create trigger order_binding before insert on public.hm_binding for each row execute function public.hm_order_binding();
commit;
