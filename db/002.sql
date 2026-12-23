-- Online controls for existing scopes. Runtime can read only.
begin;
create table public.hm_control (
  scope text not null references public.hm_stream(scope),
  revision bigint not null check (revision > 0),
  action text not null check (action in ('pause','resume','revoke')),
  credential_id text,
  ticket text not null check (ticket ~ '^[A-Z][A-Z0-9]{1,11}-[1-9][0-9]{0,11}$'),
  actor name not null default session_user,
  recorded timestamptz not null default clock_timestamp(),
  primary key(scope,revision),
  unique(scope,credential_id),
  check ((action = 'revoke') = (credential_id is not null)),
  check (credential_id ~ '^[a-f0-9]{64}$')
);
create index hm_control_state on public.hm_control(scope,revision desc)
  where action in ('pause','resume');
alter table public.hm_control enable row level security;
alter table public.hm_control force row level security;
create policy isolate on public.hm_control
  using (scope = current_setting('hodeconnect.scope',true))
  with check (scope = current_setting('hodeconnect.scope',true));

-- Operator transactions serialize with every protected runtime transaction.
-- Read committed takes a fresh snapshot for the policy read after the lock.
create function public.hm_order_control() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare previous bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.scope, 0));
  select coalesce(max(revision),0) into previous
    from public.hm_control where scope=new.scope;
  if new.revision <> previous + 1 then
    raise exception 'Stale control revision';
  end if;
  new.actor := session_user;
  new.recorded := clock_timestamp();
  return new;
end $$;
create trigger order_control before insert on public.hm_control
  for each row execute function public.hm_order_control();
revoke all on function public.hm_order_control from public;
commit;
