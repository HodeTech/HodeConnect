-- M4e-03. Stop writers, verify restore, append after staff 004. Regrant all roles.
begin;
set local lock_timeout='5s';
create table public.hm_submission (
 scope text references public.hm_stream(scope), intent text not null,
 fingerprint text, receipt jsonb, created timestamptz not null,
 primary key(scope,intent), check ((fingerprint is null)=(receipt is null))
);
create index hm_submission_created on public.hm_submission(scope,created);
-- Only bounded reporting dimensions. No addresses, content or template values.
alter table public.hm_message add column v2 jsonb;
create index hm_message_v2 on public.hm_message(scope,(v2->>'submission')) where v2 is not null;
create table public.hm_design (
 scope text references public.hm_stream(scope), name text not null, contract integer not null check(contract>0),
 revision integer not null check(revision>0), content integer not null check(content>0),
 action text not null check(action in ('draft','publish','disable','archive')),
 definition jsonb not null, recorded timestamptz not null default clock_timestamp(),
 primary key(scope,name,contract,revision)
);
create index hm_design_active on public.hm_design(scope,name,contract,revision desc) where action<>'draft';
create table public.hm_rules (
 scope text references public.hm_stream(scope), revision integer not null check(revision>0),
 rules jsonb not null, recorded timestamptz not null default clock_timestamp(), actor text not null,
 primary key(scope,revision)
);
create table public.hm_asset (
 scope text references public.hm_stream(scope), id text not null, expires timestamptz not null,
 state text not null default 'quarantine' check(state in ('quarantine','ready','revoked')),
 payload bytea not null, version integer not null,
 primary key(scope,id)
);
do $$
declare n text;
begin
 foreach n in array array['hm_submission','hm_design','hm_rules','hm_asset'] loop
 execute format('alter table public.%I enable row level security', n);
 execute format('alter table public.%I force row level security', n);
 execute format('create policy isolate on public.%I using (scope=current_setting(''hodeconnect.scope'',true)) with check (scope=current_setting(''hodeconnect.scope'',true))', n);
 end loop;
end $$;
commit;
