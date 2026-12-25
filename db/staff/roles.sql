-- Provision separate NOINHERIT logins, outside the service roles.
grant usage on schema staff to hc_panel,hc_sync,hc_archive;
grant select on staff.install,staff.person,staff.eligible to hc_panel;
grant select,insert,update on staff.member,staff.invitation,staff.operation to hc_panel;
grant select,insert,update,delete on staff.sessions,staff.challenge,staff.throttle to hc_panel;
grant select,insert on staff.event to hc_panel;
grant select,insert,update,delete on staff.eligible,staff.person,staff.member,
 staff.sessions,staff.invitation,staff.challenge to hc_sync;
grant select,insert(issuer,generation,synced,sequence),update(synced,sequence) on staff.install to hc_sync;
grant select,update on staff.operation to hc_sync;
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
