-- M4d-01. Preserve staff membership and the existing ordered migration ledger.
begin;
set local lock_timeout='5s';
alter table staff.throttle drop constraint throttle_pkey,
 add column source text not null default '',
 add primary key(bucket,source);
-- Reserve a separate operation slot for emergency containment.
alter table staff.operation add column emergency boolean not null default false;
drop index staff.uncertain;
create unique index uncertain on staff.operation(scope,emergency) where state='pending';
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
-- Release reader sees only the latest archived request for this scope.
create view staff.requested with (security_barrier=true) as
 select a.scope,p.revision,p.spec,p.digest,p.generation,p.operation
 from staff.application a cross join lateral (select * from staff.proposal where scope=a.scope and phase='requested' order by revision desc limit 1) p
 join staff.install i on i.generation=p.generation
 where a.scope=current_setting('hc.anchor',true) and a.anchor=a.scope
 and a.phase in ('draft','requested') and not i.locked and not i.readonly
 and i.synced between clock_timestamp()-interval '60 seconds' and clock_timestamp()
 and exists(select from staff.event e join staff.archived r using(seq)
 where e.operation=p.operation and e.action='applicationSave' and e.scope=a.scope and e.outcome='applied');
commit;
