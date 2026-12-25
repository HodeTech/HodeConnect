-- Owner only, isolated primary. Stop sync after a fresh post-recovery snapshot.
-- Restore only the independently approved pair for each listed scope.
begin;
select pg_advisory_xact_lock(78001,1);
create temporary table approval(scope text primary key, first_admin text not null, second_admin text not null,
 check(first_admin<>second_admin)) on commit drop;
insert into approval select * from jsonb_to_recordset(:'admins'::jsonb) as a(scope text,first_admin text,second_admin text);
create temporary table decision(generation uuid not null,ticket text not null check(ticket ~ '^[A-Z][A-Z0-9]{1,11}-[1-9][0-9]{0,11}$')) on commit drop;
insert into decision values(:'generation',:'ticket');
do $$
declare changed int;
begin
 if not exists(select from staff.install join decision using(generation) where locked and readonly
    and synced between clock_timestamp()-interval '60 seconds' and clock_timestamp())
    or exists(select from staff.sessions) or exists(select from staff.challenge)
    or exists(select from staff.member where status='active') or not exists(select from approval)
 then raise exception 'Recovery conditions not met'; end if;
 with restored as (
   update staff.member m set status='active',revision=revision+1,started=clock_timestamp()
   from approval a,staff.person p,staff.eligible e,staff.install i
   where m.scope=a.scope and m.person=p.id and p.enabled and p.issuer=i.issuer
     and p.subject in (a.first_admin,a.second_admin) and m.role='admin' and m.until_at is null
     and m.status='suspended' and e.person=p.id and e.scope=a.scope
   returning m.scope,m.person)
 insert into staff.event(scope,role,action,target,reason,operation,outcome,details)
 select scope,'owner','reinstate',person::text,ticket,gen_random_uuid(),'readonly',jsonb_build_object('generation',generation)
 from restored,decision;
 get diagnostics changed = row_count;
 if changed<>2*(select count(*) from approval) then raise exception 'Missing eligible permanent administrator'; end if;
 update staff.install set locked=false where singleton;
end $$;
commit;
