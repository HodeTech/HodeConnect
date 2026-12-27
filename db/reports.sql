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
-- Only exact, scoped lookups. Keep recipient tags and message contents private.
create or replace function public.hm_trace(recipient_tag text, origins text[], days integer, legacy_tag text)
returns table(id text,state text,profile text,admitted timestamptz)
language sql stable security definer set search_path=pg_catalog as $$
  select m.id,m.state::text,coalesce(m.v2->>'senderProfile',m.profile),m.admitted
  from public.hm_message m
  where m.scope=current_setting('hodeconnect.scope',true)
    and days in (1,7,30) and m.admitted>=now()-days*interval '24 hours'
    and (recipient_tag is not null or origins is not null)
    and (origins is null or cardinality(origins) between 1 and 128)
    and (recipient_tag is null or (m.v2 is not null and m.recipient=recipient_tag)
      or (m.v2 is null and m.recipient=legacy_tag))
    and (origins is null or (m.v2 is not null and coalesce(m.v2->>'slot',m.v2->>'originSlot')=any(origins)))
  order by m.admitted desc,m.id desc limit 51
$$;
alter function public.hm_trace(text,text[],integer,text) owner to hm_migrator;
revoke all on function public.hm_trace(text,text[],integer,text) from public;
grant execute on function public.hm_trace(text,text[],integer,text) to hm_reports;
commit;
