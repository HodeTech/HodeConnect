-- Owner only. Freeze the old primary, stop panel and sync, isolate restored DB.
-- Supply sequence_floor and new_generation from an independent authority and the approved business ticket.
begin;
select pg_advisory_xact_lock(78001,1);
create temporary table new_epoch(sequence_floor bigint not null check(sequence_floor>=0),generation uuid not null, ticket text not null check(ticket ~ '^[A-Z][A-Z0-9]{1,11}-[1-9][0-9]{0,11}$')) on commit drop;
insert into new_epoch values(:'sequence_floor',:'new_generation',:'ticket');
do $$ begin
 if exists(select from staff.install where locked)
 then raise exception 'Recovery already in progress'; end if;
 if not exists(select from staff.install i,new_epoch n where i.generation<>n.generation)
 then raise exception 'Independent generation required'; end if;
end $$;
update staff.install set sequence=greatest(sequence,(select sequence_floor from new_epoch)),locked=true,readonly=true,generation=(select generation from new_epoch),synced='epoch'
 where singleton;
-- With the panel and sync frozen, invalidate every generation in the restored copy.
truncate table staff.challenge,staff.sessions;
update staff.invitation set status='cancelled',revision=revision+1 where status in ('requested','approved');
-- Record only the permanent administrators actually suspended by this restore.
with paused as (
 update staff.member set status='suspended',revision=revision+1 where status='active'
 returning scope,person,role,until_at,revision
)
insert into staff.event(scope,role,action,target,reason,operation,outcome,revision,details)
select scope,'owner','recovery_suspend',person::text,ticket,gen_random_uuid(),'locked',revision,jsonb_build_object('generation',generation)
from paused,new_epoch where role='admin' and until_at is null;
insert into staff.event(role,action,target,reason,operation,outcome,details)
select 'owner','recovery',generation::text,ticket,gen_random_uuid(),'locked',jsonb_build_object('generation',generation) from new_epoch;
commit;
