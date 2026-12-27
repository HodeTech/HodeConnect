-- Position 17. Stop all writers and verify the encrypted position 16 backup.
begin;
alter table public.hm_message add column cancel_requested boolean not null default false;
alter table public.hm_stream add column last_api_at timestamptz, add column last_feed_at timestamptz;
create function hm_private.guard_cancel() returns trigger language plpgsql
 security invoker set search_path=pg_catalog as $$
begin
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
 if old.v2 is not null and current_user in ('hm_api','hm_worker','hm_inbox','hodeconnect') and current_setting('hodeconnect.schema',true) is distinct from '13'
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
commit;
