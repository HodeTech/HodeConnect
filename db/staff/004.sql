-- Bind live sessions to the last approved directory credentials and revocation time.
begin;
alter table staff.person add column auth_stamp text
 check (auth_stamp is null or auth_stamp ~ '^[0-9a-f]{64}$');
commit;
