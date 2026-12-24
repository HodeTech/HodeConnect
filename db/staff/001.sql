-- Separate from the delivery migration stream. Run once as owner.
begin;
create schema staff;
revoke all on schema staff from public;
set local search_path=staff,pg_catalog;
create table install(
 singleton boolean primary key default true check(singleton),
 issuer text not null, generation uuid not null, synced timestamptz not null, sequence bigint not null,
 locked boolean not null default false, readonly boolean not null default true);
create table person(
 id uuid primary key default gen_random_uuid(), issuer text not null, subject text not null,
 label text not null, factor bigint not null, enabled boolean not null default true,
 since timestamptz not null default date_trunc('second',clock_timestamp()),
 unique(issuer,subject));
create table eligible(
 scope text not null, person uuid references person, primary key(scope,person));
create type staff_role as enum('admin','approver','support','operations','finance','editor');
create table member(
 scope text not null, person uuid not null references person, role staff_role not null,
 started timestamptz not null default now(), until_at timestamptz,
 status text not null check(status in ('active','suspended','removed')),
 revision int not null default 1 check(revision>0), primary key(scope,person));
create index member_person on member(person,scope);
create table invitation(
 id uuid primary key, scope text not null, target uuid not null references person,
 requester uuid not null references person, approver uuid references person, role staff_role not null,
 prior staff_role, reason text not null, revision int not null default 1, expected int not null,
 status text not null check(status in ('requested','approved','denied','cancelled','accepted')),
 expires timestamptz not null default now()+interval '24 hours', until_at timestamptz,
 check(target<>requester and approver<>requester and approver<>target));
create unique index single_offer on invitation(scope,target) where status in ('requested','approved');
create index open_decisions on invitation(scope,status,id);
create index candidate on invitation(target,status);
create table sessions(
 token text primary key, id uuid not null unique default gen_random_uuid(),
 person uuid not null references person, scope text, revision int, generation uuid not null,
 authenticated timestamptz not null, touched timestamptz not null default clock_timestamp(),
 ends timestamptz not null, check((scope is null)=(revision is null)));
create index person_sessions on sessions(person);
create index stale_sessions on sessions(ends);
create table challenge(
 handle text primary key, nonce text not null, verifier text not null, state text not null,
 generation uuid not null, expires timestamptz not null default now()+interval '3 minutes');
create table throttle(bucket bigint primary key, hits int not null);
create table event(
 seq bigint generated always as identity primary key, at timestamptz not null default clock_timestamp(),
 actor uuid, role text not null, scope text, action text not null, target text not null,
 prior bigint, revision bigint, reason text not null, operation uuid not null, outcome text not null, details jsonb);
create index event_operation on event(operation);
create index history on event(scope,seq desc);
create table operation(
 id uuid primary key, actor uuid not null, scope text, fingerprint text not null,
 state text not null check(state in ('pending','applied','denied')), result jsonb);
create unique index uncertain on operation(scope) where state='pending';
create table archived(seq bigint primary key references event, stored timestamptz default now());
commit;
