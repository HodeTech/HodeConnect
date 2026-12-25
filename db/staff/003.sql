-- M4d-01. Preserve staff membership and the existing ordered migration ledger.
begin;
create table staff.creation(
 anchor text not null, person uuid references staff.person, generation uuid not null,
 membership int not null, expires timestamptz not null, primary key(anchor,person)
);
create table staff.application(
 scope text primary key, anchor text not null, creator uuid not null references staff.person,
 revision int not null check(revision>0), phase text not null check(phase in ('draft','closed','requested')),
 updated timestamptz not null default clock_timestamp()
);
create index application_list on staff.application(anchor,creator,phase,scope);
create table staff.proposal(
 scope text references staff.application, revision int not null, generation uuid not null,
 operation uuid not null unique references staff.operation, spec jsonb not null,
 phase text not null, digest text not null, primary key(scope,revision)
);
alter table staff.application enable row level security;
alter table staff.application force row level security;
alter table staff.proposal enable row level security;
alter table staff.proposal force row level security;
create policy visible on staff.application using (
 scope=current_setting('hc.anchor',true) or
 (anchor=current_setting('hc.anchor',true) and creator::text=current_setting('hc.creator',true))
);
create policy visible on staff.proposal using (exists(select from staff.application a where a.scope=proposal.scope));
commit;
