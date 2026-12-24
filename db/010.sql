-- M4b-02. Apply as migration owner with application sessions stopped after 009.
-- Leave missing historical timestamps unknown. Never invent the receipt time.
begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;
-- Retain first eligibility while due advances during retry.
-- A later feedback debit is not a direct provider acknowledgement.
alter table public.hm_message add column initial_due timestamptz,
 add column acknowledged_at timestamptz;
alter table public.hm_evidence add column occurred_at timestamptz,
 add column received_at timestamptz;
alter table public.hm_evidence alter column received_at set default clock_timestamp();
create index hm_evidence_received on public.hm_evidence(scope,received_at);
commit;
