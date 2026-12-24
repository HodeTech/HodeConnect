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
archive_command='test -f $PWD/archive/%f || cp %p $PWD/archive/%f'
CONFIG
pg_ctl -D db -l log -w start >/dev/null
sql() { psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
sql -f /fixture/001.sql
sql <<'SQL'
insert into staff.install(issuer,generation,synced,sequence) values('lab',gen_random_uuid(),now(),1);
insert into staff.person(issuer,subject,label,factor) values ('lab','operator','Lab',1);
insert into staff.member(scope,person,role,status) select 'lab/test/api/staging',id,'admin','active' from staff.person;
insert into staff.sessions(token,person,generation,authenticated,ends) select 'lab',id,generation,now(),now()+interval '5 min' from staff.person,staff.install;
SQL
pg_basebackup -D copy --checkpoint=fast -X stream
pg_verifybackup copy
sql -c "update staff.install set sequence=2"
segment=$(sql -c "select pg_walfile_name(pg_create_restore_point('hc_known'))")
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
# No service is running. Show exactly which restored authorization is stale.
test "$(sql -c "select sequence from staff.install")" = 2
test "$(sql -c "select status from staff.member")" = active
test "$(sql -c "select count(*) from staff.sessions")" = 1
sql -v new_generation="$(sql -c 'select gen_random_uuid()')" -v ticket=LAB-114 -f /fixture/recover.sql >/dev/null
test "$(sql -c "select locked and readonly and not exists(select from staff.sessions) and not exists(select from staff.member where status='active') from staff.install")" = t
echo "PITR isolated and locked in $(($(millis)-start)) ms. Replayed boundary 2 of 3. Writes remain closed."
pg_ctl -D copy -m fast -w stop >/dev/null
