-- Apply after 015 to separately provisioned non-owner logins of these names.
begin;
grant select(scope,profile,revision,target,plan) on hm_route to hm_api,hm_worker;
grant select on hm_route_health to hm_api,hm_worker;
grant select,insert(scope,request_hash,payload_hash,results) on hm_webhook to hm_inbox;
grant select,insert on hm_submission,hm_design to hm_api;
grant select,insert(scope,id,expires,payload,version,created) on hm_asset to hm_api;
grant select on hm_rules to hm_api,hm_worker;
grant select on hm_design to hm_worker;
grant select(scope,id,state,expires,version,created) on hm_asset to hm_worker;
grant select,delete on hm_submission to hm_worker;
grant delete on hm_asset to hm_worker;
grant select(v2,cancel_requested),update(cancel_requested) on hm_message to hm_api;
grant select(scope,id,cancel_requested,state,accepted,delivered) on hm_delivery to hm_api;
grant update(last_api_at,last_feed_at) on hm_stream to hm_api;
grant select on hm_stream to hm_api,hm_worker,hm_inbox;
grant select(scope,action,revision,credential_id) on hm_control to hm_api,hm_worker;
grant select,insert on hm_template_version,hm_template_change to hm_api;
grant select(scope,id,version,base,definition,created_at) on hm_template_version to hm_worker;
grant select(template_id,template_version,base_pin) on hm_message to hm_api;
grant select on hm_catalog_revision to hm_api;
grant select on hm_key to hm_api,hm_worker;
grant select on hm_gate to hm_worker;
grant select on hm_intake to hm_worker,hm_inbox;
grant update(sequence) on hm_stream to hm_api,hm_worker,hm_inbox;
grant insert on hm_event to hm_api,hm_worker,hm_inbox;
grant select(scope,id,state,profile,revision,admitted,changed,due,deadline,reference,trace_parent,recipient,payload_version)
  on hm_message to hm_api,hm_inbox;
grant update(state,changed,revision,payload) on hm_message to hm_api,hm_inbox;
grant execute on function hm_check to hm_api,hm_worker;
grant execute on function hm_trust,hm_publish,hm_budget to hm_api;

grant insert,update(catalog_generation,catalog_digest,payload_version,messaging_revision,messaging_pin) on hm_stream to hm_api;
grant select(intent,fingerprint,content_pin,content_revoked),insert,update(content_revoked) on hm_message to hm_api;
grant select on hm_event,hm_suppression to hm_api;
grant insert on hm_catalog_revision,hm_key to hm_api;

grant select,update(changed,revision,state,payload,payload_version,tries,attempt,receipt,due,acknowledged_at),delete on hm_message to hm_worker;
grant update(floor) on hm_stream to hm_worker;
grant select,delete on hm_event to hm_worker;
grant select on hm_suppression to hm_worker;
grant execute on function hm_lock_limits,hm_reserve,hm_policies,hm_window,hm_prune_usage,hm_prune_webhooks,hm_record_tls to hm_worker;

grant select on hm_ledger to hm_worker,hm_inbox;
grant select,insert on hm_attempt_receipt,hm_review to hm_worker,hm_inbox;
grant execute on function hm_resolve to hm_worker,hm_inbox;

grant select(attempt,receipt,route,evidence_route,tries,safety_tags),update(receipt,attempt) on hm_message to hm_inbox;
revoke update(route) on hm_intake from hm_inbox;
grant insert(scope,route,epoch,healthy),update(epoch,healthy) on hm_intake to hm_inbox;
grant insert on hm_suppression to hm_inbox;
revoke insert on hm_evidence from hm_inbox;
grant select,insert(scope,route,event_key,message_id,kind,attempt,occurred_at) on hm_evidence to hm_inbox;
grant execute on function hm_safety to hm_inbox;
grant select on hm_binding to hm_api,hm_worker,hm_platform;
grant insert(scope,generation,digest,authority,pair,epoch,revision,proposal,expires,mode,monthly,identities,route,identity_context,after_stop,registry,flexible,provider_observed,continuity) on hm_binding to hm_platform;
grant select on hm_gate to hm_platform;
grant execute on function hm_lease to hm_platform;
grant select(scope,action,revision,credential_id) on hm_control to hm_platform;
grant select,update(opened,completed) on hm_probe to hm_api;
grant select(scope,generation,credential,certificate,completed) on hm_probe to hm_platform;
commit;
