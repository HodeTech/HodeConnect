#!/bin/sh
# Runs only inside an ephemeral, networkless PostgreSQL container.
set -eu
test "$(id -un)" = postgres
cd "$(mktemp -d)"
export PGHOST="$PWD" PGDATABASE=postgres
mkdir archive
initdb -D db --no-locale -E UTF8 -A trust >/dev/null
cat >> db/postgresql.conf <<CONFIG
listen_addresses=''
unix_socket_directories='$PWD'
archive_mode=on
archive_command='if test -f $PWD/archive/%f; then cmp %p $PWD/archive/%f; else cp %p $PWD/archive/.%f.tmp && mv $PWD/archive/.%f.tmp $PWD/archive/%f; fi'
CONFIG
pg_ctl -D db -l log -w start >/dev/null
sql() { psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
for version in $(seq -w 1 10); do sql -f "/migrations/0$version.sql"; done
sql -f /fixture/001.sql
sql <<'SQL'
insert into staff.install(issuer,generation,synced,sequence) values('lab',gen_random_uuid(),now(),1);
insert into staff.person(issuer,subject,label,factor) values ('lab','operator','Lab',1);
insert into staff.member(scope,person,role,status) select 'lab/test/api/staging',id,'admin','active' from staff.person;
insert into staff.sessions(token,person,generation,authenticated,ends) select 'lab',id,generation,now(),now()+interval '5 min' from staff.person,staff.install;
insert into staff.challenge(handle,nonce,verifier,state,generation) select 'test','test','test','test',generation from staff.install;
insert into staff.person(issuer,subject,label,factor) values ('lab','candidate','Test',1);
insert into staff.invitation(id,scope,target,requester,role,reason,expected,status)
 select gen_random_uuid(),'lab/test/api/staging',p.id,m.person,'admin','LAB-2',0,'approved'
 from staff.person p cross join staff.member m where p.subject='candidate';
insert into staff.invitation(id,scope,target,requester,role,reason,expected,status)
 select gen_random_uuid(),'lab/other/api/staging',p.id,m.person,'finance','LAB-3',0,'requested'
 from staff.person p cross join staff.member m where p.subject='candidate';
SQL
sql -f /fixture/002.sql
test "$(sql -c "select not exists(select from staff.sessions) and not exists(select from staff.challenge)")" = t
test "$(sql -c "select status from staff.invitation where role='admin'")" = cancelled
test "$(sql -c "select status from staff.invitation where role='finance'")" = requested
sql -c "insert into staff.sessions(token,person,generation,authenticated,ends) select 'new',person,generation,now(),now()+interval '5 min' from staff.member,staff.install"
sql -c "insert into staff.challenge(handle,nonce,verifier,state,generation) select 'restored','test','test','test',generation from staff.install"
sql -f /fixture/003.sql
sql -f /migrations/011.sql
sql -f /fixture/004.sql
sql -c "insert into hm_stream(scope,key_check) values('lab/test/api/staging','lab')"
pg_basebackup -D copy --checkpoint=fast -X stream
pg_verifybackup copy
sql -f /migrations/012.sql
sql -f /migrations/013.sql
sql -f /migrations/014.sql
sql -f /migrations/015.sql
sql -c "insert into hm_private.provider_tls values('lab/test/api/staging',1,'before',now(),true,false)"
sql -c "insert into hm_webhook(scope,request_hash,payload_hash,results) values('lab/test/api/staging',repeat('a',64),repeat('b',64),array['invalid'])"

sql -c "insert into hm_submission(scope,intent,created) values('lab/test/api/staging','cancelled',now())"
sql -c "update staff.install set sequence=2"
segment=$(sql -c "select pg_walfile_name(pg_create_restore_point('hc_known'))")
sql -c "update hm_private.provider_tls set pin='after';delete from hm_webhook"

sql -c "insert into hm_submission(scope,intent,created) values('lab/test/api/staging','later',now())"
sql -c "update staff.member set status='removed';update staff.install set sequence=3"
sql -c "select pg_switch_wal()" >/dev/null
for _ in $(seq 1 100); do
  if test -f "db/pg_wal/archive_status/$segment.done"; then break; fi
  sleep 0.1
done
test -f "db/pg_wal/archive_status/$segment.done"
pg_ctl -D db -m immediate -w stop >/dev/null
millis() { awk '{printf "%.0f", $1*1000}' /proc/uptime; }
start=$(millis)
cat >> copy/postgresql.conf <<CONFIG
archive_mode=off
hot_standby=off
restore_command='cp $PWD/archive/%f %p'
recovery_target_name='hc_known'
recovery_target_action='promote'
CONFIG
touch copy/recovery.signal
pg_ctl -D copy -l recovery-log -w start >/dev/null
for _ in $(seq 1 150); do
  if test "$(sql -c 'select not pg_is_in_recovery()' 2>/dev/null)" = t; then break; fi
  sleep 0.1
done
test "$(sql -c 'select not pg_is_in_recovery()')" = t
test "$(sql -c "select intent from hm_submission")" = cancelled
test "$(sql -c 'select pin from hm_private.provider_tls')" = before
test "$(sql -c 'select count(*) from hm_webhook')" = 1
test "$(sql -c "select count(*) from pg_class where relname in ('hm_route','hm_webhook') and relrowsecurity and relforcerowsecurity")" = 2
test "$(sql -c "select count(*) from pg_proc where proname in ('hm_prune_webhooks','hm_record_tls') and prosecdef")" = 2

test "$(sql -c "select history_from is not null from hm_stream")" = t
# No service is running. Show exactly which restored authorization is stale.
test "$(sql -c "select sequence from staff.install")" = 2
test "$(sql -c "select status from staff.member")" = active
test "$(sql -c "select count(*) from staff.sessions")" = 1
test "$(sql -c "select count(*) from staff.challenge")" = 1
sql -v sequence_floor=3 -v new_generation="$(sql -c 'select gen_random_uuid()')" -v ticket=LAB-114 -f /fixture/recover.sql >/dev/null
test "$(sql -c "select sequence=3 and locked and readonly and not exists(select from staff.challenge) and not exists(select from staff.sessions) and not exists(select from staff.member where status='active') from staff.install")" = t
echo "PITR isolated and locked in $(($(millis)-start)) ms. Replayed boundary 2 of 3. Writes remain closed."
sql <<'SQL'
insert into staff.person(issuer,subject,label,factor) values ('lab','backup','Backup',1);
insert into staff.member(scope,person,role,status) select 'lab/test/api/staging',id,'admin','suspended' from staff.person where subject='backup';
insert into staff.eligible select scope,person from staff.member;
update staff.install set sequence=4,synced=clock_timestamp();
SQL
reinstate() {
  approved_pair="$1"
  sql -v generation="$(sql -c 'select generation from staff.install')" -v ticket=LAB-115 -v admins="$approved_pair" -f /fixture/reinstate.sql >/dev/null
}
if reinstate '[{"scope":"lab/test/api/staging","first_admin":"operator","second_admin":"candidate"}]' 2>/dev/null; then exit 1; fi
reinstate '[{"scope":"lab/test/api/staging","first_admin":"operator","second_admin":"backup"}]'
test "$(sql -c "select not locked and readonly and (select count(*) from staff.member where status='active')=2 from staff.install")" = t
echo "Only the approved pair reinstated. Writes remain closed."
pg_ctl -D copy -m fast -w stop >/dev/null
