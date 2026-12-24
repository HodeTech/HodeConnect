-- Dedicated control login. Reapply as the migration owner after 010.
grant select(scope) on hm_stream to hm_operator;
grant select,insert(scope,revision,action,ticket,credential_id) on hm_control to hm_operator;
