begin;
grant select on hm_route_health to hm_reports;
grant select(scope,profile,revision,target,plan,recorded) on hm_route to hm_reports;
grant select(scope,received,results) on hm_webhook to hm_reports;
grant select on hm_rules to hm_reports;
grant select on hm_usage_message to hm_reports;
grant select(scope,history_from,last_api_at,last_feed_at) on hm_stream to hm_reports;
-- Apply after 015 to the separate staff reporting login.
grant select(scope,id,state,profile,revision,admitted,changed,due,attempt,initial_due,acknowledged_at,deadline,cancel_requested) on hm_message to hm_reports;
grant select(scope,message_id,kind,occurred_at,received_at) on hm_evidence to hm_reports;
grant select(scope,attempt) on hm_review to hm_reports;
grant select(scope,attempt,message_id,created,tariff,micros,outcome) on hm_ledger to hm_reports;
grant select(scope,route,epoch,checked,healthy) on hm_intake to hm_reports;
grant select(scope,id,base,version) on hm_template_version to hm_reports;
grant select(scope,id,revision,active) on hm_template_change to hm_reports;
grant execute on function public.hm_rule_usage to hm_reports;
commit;
