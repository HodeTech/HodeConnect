begin;
grant select on hm_route_health to hm_operator;
grant select,insert(scope,profile,revision,target,plan,actor,operation) on hm_route to hm_operator;
grant select,insert on hm_rules to hm_operator;
revoke update(state),select(scope,id,state,expires) on hm_asset from hm_operator;
-- Dedicated control login. Reapply as the migration owner after 015.
grant select(scope) on hm_stream to hm_operator;
grant select,insert(scope,revision,action,ticket,credential_id) on hm_control to hm_operator;
grant select(scope,generation,revision,proposal,identities,mode,route,after_stop,expires,recorded,monthly,registry,epoch,identity_context,pair,digest,flexible) on hm_binding to hm_operator;
grant select,insert(scope,generation,credential,certificate) on hm_probe to hm_operator;
commit;
