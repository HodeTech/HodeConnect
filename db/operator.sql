begin;
-- Dedicated control login. Reapply as the migration owner after 011.
grant select(scope) on hm_stream to hm_operator;
grant select,insert(scope,revision,action,ticket,credential_id) on hm_control to hm_operator;
grant select(scope,generation,revision,proposal,identities,mode,route,after_stop,expires,recorded,monthly,registry,epoch,identity_context,pair,digest) on hm_binding to hm_operator;
grant select,insert(scope,generation,credential,certificate) on hm_probe to hm_operator;
commit;
