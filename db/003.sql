-- Optional server-generated trace context, never an incoming header or baggage.
begin;
alter table public.hm_message add column trace_parent text
  check (trace_parent ~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$');
-- Pre-upgrade messages retain a null route and use the original binding until drained.
alter table public.hm_message add column evidence_route text;
create unique index hm_route_receipt on public.hm_message(scope,evidence_route,receipt)
  where evidence_route is not null and receipt is not null;
create index hm_unresolved on public.hm_message(scope,state,changed)
  where state in ('unknown','dispatching','submitted','delayed');
commit;
