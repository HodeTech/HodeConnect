begin;
-- Reapplicable after 003. Remove prior broad grants, including column grants.
revoke all on all tables in schema staff from hc_panel,hc_sync,hc_archive,hm_platform;

-- Setup runs under the directory lock before the singleton is inserted.
-- Once initialized, neither recovery nor a directory refresh can seed a member.
create or replace function staff.seed_member(s text, who text, authority text, initial staff.staff_role)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare target uuid;
begin
 perform pg_advisory_xact_lock(78001,1);
 if exists(select from staff.install) or initial not in ('admin','approver')
 then raise exception 'Setup closed'; end if;
 insert into staff.member(scope,person,role,status)
 select e.scope,p.id,initial,'active' from staff.eligible e join staff.person p on p.id=e.person
 where e.scope=s and p.subject=who and p.issuer=authority and p.enabled returning person into strict target;
 return target;
end $$;
revoke all on function staff.seed_member from public;
grant execute on function staff.seed_member to hc_sync;

-- The directory may only remove access, never grant or reactivate it.
create or replace function staff.check_revocation() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if current_user='hc_sync' and
   (new.revision<>old.revision+1 or new.status<>case when tg_table_name='member' then 'removed' else 'cancelled' end)
 then raise exception 'Invalid directory transition'; end if;
 return new;
end $$;
revoke all on function staff.check_revocation from public;
create or replace trigger restrict_sync before update on staff.member for each row execute function staff.check_revocation();
create or replace trigger restrict_sync before update on staff.invitation for each row execute function staff.check_revocation();

-- Saving a draft supersedes any earlier, unpublished request.
create or replace view staff.requested with (security_barrier=true) as
 select a.scope,p.revision,p.spec,p.digest,p.generation,p.operation
 from staff.application a cross join lateral (select * from staff.proposal where scope=a.scope and phase='requested' order by revision desc limit 1) p
 join staff.install i on i.generation=p.generation
 where a.scope=current_setting('hc.anchor',true) and a.anchor=a.scope
 and a.phase='requested' and a.revision=p.revision and not i.locked and not i.readonly
 and i.synced between clock_timestamp()-interval '60 seconds' and clock_timestamp()
 and exists(select from staff.event e join staff.archived r using(seq)
 where e.operation=p.operation and e.action='applicationSave' and e.scope=a.scope and e.outcome='applied');

-- Provision separate NOINHERIT logins, outside the service roles.
grant usage on schema staff to hc_panel,hc_sync,hc_archive;
grant select on staff.install,staff.person,staff.eligible to hc_panel;
grant select,insert,update on staff.member,staff.invitation to hc_panel;
grant select,insert,update(state,result) on staff.operation to hc_panel;
grant select,insert,update,delete on staff.sessions,staff.challenge,staff.throttle to hc_panel;
grant select,insert on staff.event to hc_panel;
grant select,insert,delete on staff.eligible to hc_sync;
grant select,insert(issuer,subject,label,factor,auth_stamp),update(label,enabled,factor,since,auth_stamp) on staff.person to hc_sync;
grant select,update(status,revision) on staff.member,staff.invitation to hc_sync;
grant select(person,scope),delete on staff.sessions to hc_sync;
grant select,insert(issuer,generation,synced,sequence),update(synced,sequence) on staff.install to hc_sync;
grant select,update(state) on staff.operation to hc_sync;
grant insert on staff.event to hc_sync;
grant select on staff.event,staff.archived to hc_archive;
grant insert(seq) on staff.archived to hc_archive;

grant select(generation) on staff.install to hc_archive;
grant select on staff.creation to hc_panel;
grant select,insert,update(anchor,revision,phase,updated) on staff.application to hc_panel;
grant select,insert on staff.proposal to hc_panel;
grant select,insert,delete on staff.creation to hc_sync;
grant usage on schema staff to hm_platform;
grant select on staff.requested to hm_platform;
commit;
