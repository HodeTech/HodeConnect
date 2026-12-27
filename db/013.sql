-- Position 17. Stop all writers and verify the encrypted position 16 backup.
begin;
set local lock_timeout='5s';
create index hm_sink_activity on public.hm_message(scope,sink_delivery)
 where sink_delivery is not null;
alter table public.hm_message add column cancel_requested boolean not null default false;
alter table public.hm_stream add column last_api_at timestamptz, add column last_feed_at timestamptz;
create function hm_private.guard_cancel() returns trigger language plpgsql
 security invoker set search_path=pg_catalog as $$
begin
 if current_user in ('hm_api','hm_worker','hm_inbox','hodeconnect') and current_setting('hodeconnect.schema',true) is distinct from '13'
 then raise exception 'Incompatible runtime'; end if;
 if not new.cancel_requested or old.state<>'dispatching' or new.state<>old.state
 then raise exception 'Invalid cancellation intent'; end if;
 return new;
end $$;
revoke all on function hm_private.guard_cancel from public;
create trigger guard_cancel before update of cancel_requested on public.hm_message
 for each row execute function hm_private.guard_cancel();

-- No provider identifier, raw event or timestamp from an unrelated attempt.
create view public.hm_delivery with (security_barrier=true) as
 select m.scope,m.id,m.cancel_requested,m.state,
   (select min(e.occurred_at) from public.hm_evidence e where e.scope=m.scope
     and e.message_id=m.id and e.attempt=m.attempt and e.kind='accepted') as accepted,
   (select min(e.occurred_at) from public.hm_evidence e where e.scope=m.scope
     and e.message_id=m.id and e.attempt=m.attempt and e.kind='delivered') as delivered
 from public.hm_message m where m.scope=current_setting('hodeconnect.scope',true);
create or replace function hm_private.guard_delivery() returns trigger language plpgsql
 security invoker set search_path=pg_catalog as $$
begin
 if (old.v2 is not null or old.cancel_requested or (tg_op='UPDATE' and new.cancel_requested)) and current_user in ('hm_api','hm_worker','hm_inbox','hodeconnect') and current_setting('hodeconnect.schema',true) is distinct from '13'
 then raise exception 'Incompatible delivery runtime'; end if;
 if tg_op='DELETE' then
   if current_user='hm_worker' and (greatest(old.admitted,old.changed)>clock_timestamp()-interval '768 hours'
      or old.deadline>clock_timestamp()) then raise exception 'Message retention still active'; end if;
   return old;
 end if;
 -- Retain even a completed cancellation if contradictory late evidence
 -- later forces reconciliation, including cancellations predating 013.
 if new.state='cancelled' or old.state='cancelled'
 then new.cancel_requested:=true; end if;
 if current_user='hm_worker' and old.state='submitted' and new.state='delivered'
 then new.sink_delivery:=new.changed; end if;
 return new;
end $$;
revoke all on function hm_private.guard_delivery from public;
-- The publisher may append, but an active provider cannot skip checks
-- or advance the signed head with an observation a running peer must refuse.
alter table public.hm_binding add column provider_observed timestamptz,
 add column continuity text check(continuity ~ '^[a-f0-9]{64}$');
create function hm_private.guard_publication() returns trigger language plpgsql
 security invoker set search_path=pg_catalog as $$
declare prior public.hm_binding%rowtype;
begin
 if split_part(new.scope,'/',4)='production' then
   if not exists(select from staff.requested where scope=new.scope
        and revision=new.revision and digest=new.proposal)
   then raise exception 'Missing current archived request'; end if;
 end if;
 if new.mode<>'active' or new.route<>'ses-production' then return new; end if;
 -- order_binding has already acquired the scope lock.
 select * into prior from public.hm_binding where scope=new.scope and generation=new.generation-1;
 if not found or prior.expires<=new.recorded or prior.route<>new.route or prior.pair<>new.pair
    or prior.epoch<>new.epoch or prior.proposal<>new.proposal or prior.identity_context<>new.identity_context
    or jsonb_path_query_array(prior.identities,'$[*] ? (!exists(@.until))')<>new.identities
    or new.provider_observed is null or new.provider_observed>new.recorded or new.continuity is null
 then raise exception 'Unverified activation';end if;
 if prior.mode='active' then
   if prior.provider_observed is null or prior.provider_observed>=new.provider_observed
      or prior.continuity is distinct from new.continuity
   then raise exception 'Invalid provider renewal';end if;
 elsif exists(select from jsonb_array_elements(new.identities) i where not exists(
    select from public.hm_probe p where p.scope=new.scope and p.generation=prior.generation
       and p.credential=i->>'key' and p.certificate=i->>'certificate'
       and p.completed between new.recorded-interval '10 minutes' and new.recorded))
 then raise exception 'Fresh per-identity checks required';end if;
 return new;
end $$;
revoke all on function hm_private.guard_publication from public;
create trigger verify_publication before insert on public.hm_binding for each row execute function hm_private.guard_publication();
commit;
