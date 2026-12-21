-- The event key index cannot locate a message's dependent evidence efficiently.
begin;
create index hm_evidence_message on public.hm_evidence(scope, message_id);
commit;
