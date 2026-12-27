-- M4e-03. Stop writers, verify restore, append after staff 004. Regrant all roles.
begin;
set local lock_timeout='5s';
-- The prior cleanup could discard admissions older than 30 days and
-- dimensions of more recent debits. Fresh streams have full history.
alter table public.hm_stream
 add column messaging_revision bigint not null default 0 check(messaging_revision>=0),
 add column messaging_pin text,
 add column history_from timestamptz default statement_timestamp();
alter table public.hm_stream alter column history_from drop default;
create table public.hm_submission (
 scope text references public.hm_stream(scope), intent text not null,
 fingerprint text, receipt jsonb, created timestamptz not null,
 constraint hm_receipt_shape check(receipt is null or
 (jsonb_typeof(receipt)='object' and coalesce(receipt->>'id' ~ '^sub_[a-zA-Z0-9_-]{24}$',false)
 and octet_length(receipt::text)<=131072)),
 primary key(scope,intent), check ((fingerprint is null)=(receipt is null))
);
create index hm_submission_group on public.hm_submission(scope,(receipt->>'id'));
create index hm_submission_created on public.hm_submission(scope,created);
-- Only bounded reporting dimensions. No addresses, content or template values.
alter table public.hm_message add column v2 jsonb check (v2 is null or (
   jsonb_typeof(v2)='object' and octet_length(v2::text)<=8192
   and coalesce(v2->>'mode' in ('direct','template'),false)
   and coalesce(v2->>'submission' ~ '^sub_[a-zA-Z0-9_-]{24}$',false)
   and deadline<=admitted+interval '2160 hours'));
create index hm_message_v2_edition on public.hm_message(scope,(v2->>'key'),((v2->>'contractVersion')::int))
 where state in ('scheduled','queued','retry_wait','dispatching');
create index hm_message_v2 on public.hm_message(scope,(v2->>'submission')) where v2 is not null;
-- Keep the frequent worker snapshot independent of total message history.
create index hm_recent_design_failure on public.hm_message(scope,changed)
 where state='failed' and v2->>'mode'='template';
create index hm_recent_delivery_failure on public.hm_message(scope,changed)
 where state='failed' and v2->>'mode' is distinct from 'template';
create index hm_evidence_undated on public.hm_evidence(scope,received_at) where occurred_at is null;
create index hm_evidence_occurred on public.hm_evidence(scope,occurred_at);
create table public.hm_design (
 scope text references public.hm_stream(scope), name text not null, contract integer not null check(contract>0),
 revision integer not null check(revision>0), content integer not null check(content>0),
 action text not null check(action in ('draft','publish','disable','archive')),
 operation uuid, request_hash text, unique(scope,operation),
 actor text not null, definition jsonb not null constraint hm_definition_shape check (
   jsonb_typeof(definition)='object' and definition ?& array['key','translations','variables']
   and octet_length(definition::text)<=524288), recorded timestamptz not null default clock_timestamp(),
 primary key(scope,name,contract,revision)
);
create index hm_design_active on public.hm_design(scope,name,contract,revision desc) where action<>'draft';
create table public.hm_rules (
 scope text references public.hm_stream(scope), revision integer not null check(revision>0),
 rules jsonb not null constraint hm_rule_shape check(case when jsonb_typeof(rules)='array'
 then jsonb_array_length(rules)<=32 and jsonb_path_match(rules,
 '!(exists($[*] ? (@.type() != "object" || !exists(@.id) || !exists(@.period) || !exists(@.limit) || !exists(@.measure) || !exists(@.mode))))')
 else false end), recorded timestamptz not null default clock_timestamp(), actor text not null,operation uuid, unique(scope,operation),
 primary key(scope,revision)
);
create table public.hm_asset (
 scope text references public.hm_stream(scope), id text not null constraint hm_asset_key check(id ~ '^asset_[a-zA-Z0-9_-]{24}$'), expires timestamptz not null,
 state text not null default 'quarantine' check(state in ('quarantine','ready','revoked')),
 payload bytea not null, version integer not null check(version>=0),
 created timestamptz not null, check(expires>created and expires<=created+interval '2160 hours'),
 primary key(scope,id)
);
create index hm_asset_expiry on public.hm_asset(scope,expires,id);
create index hm_asset_scan on public.hm_asset(scope,expires,id) where state='quarantine';
alter table public.hm_message add column sink_delivery timestamptz;
-- Exclude capacity and attachment identifiers from reporting grants.
create view public.hm_usage_message with (security_barrier=true) as
 select scope,id,state,admitted,profile,template_id,template_version,sink_delivery,
 v2 - array['capacity','assets'] as v2 from public.hm_message
 where scope=current_setting('hodeconnect.scope',true);

-- Compatibility fence, not a credential. Older processes cannot transition
-- new envelopes. A split sink has no permission to create provider evidence.
create function hm_private.guard_delivery() returns trigger language plpgsql
 security invoker set search_path=pg_catalog as $$
begin
 if old.v2 is not null and current_user in ('hm_api','hm_worker','hm_inbox','hodeconnect') and current_setting('hodeconnect.schema',true) is distinct from '12'
 then raise exception 'Incompatible delivery runtime'; end if;
 if tg_op='DELETE' then
   if current_user='hm_worker' and (greatest(old.admitted,old.changed)>clock_timestamp()-interval '768 hours'
      or old.deadline>clock_timestamp()) then raise exception 'Message retention still active'; end if;
   return old;
 end if;
 if current_user='hm_worker' and old.state='submitted' and new.state='delivered'
 then new.sink_delivery:=new.changed; end if;
 return new;
end $$;
revoke all on function hm_private.guard_delivery from public;
create trigger guard_delivery before update of state,payload or delete on public.hm_message
 for each row execute function hm_private.guard_delivery();

create function hm_private.guard_cleanup() returns trigger language plpgsql
 security invoker set search_path=pg_catalog as $$
begin
 if current_user='hm_worker' then
  if tg_table_name='hm_asset' then
    if old.expires>clock_timestamp() then raise exception 'Asset retention still active'; end if;
  elsif old.created>clock_timestamp()-interval '768 hours' or exists(
    select from public.hm_message where scope=old.scope and v2->>'submission'=old.receipt->>'id'
    and (greatest(admitted,changed)>clock_timestamp()-interval '768 hours' or deadline>clock_timestamp()
      or state not in ('delivered','bounced','complained','suppressed','failed','expired','cancelled')))
  then raise exception 'Receipt retention still active'; end if;
 end if;
 return old;
end $$;
revoke all on function hm_private.guard_cleanup from public;
create trigger guard_cleanup before delete on public.hm_asset for each row execute function hm_private.guard_cleanup();
create trigger guard_cleanup before delete on public.hm_submission for each row execute function hm_private.guard_cleanup();
do $$
declare n text;
begin
 foreach n in array array['hm_submission','hm_design','hm_rules','hm_asset'] loop
 execute format('alter table public.%I enable row level security', n);
 execute format('alter table public.%I force row level security', n);
 execute format('create policy isolate on public.%I using (scope=current_setting(''hodeconnect.scope'',true)) with check (scope=current_setting(''hodeconnect.scope'',true))', n);
 end loop;
end $$;
-- Same ledger and tariff checks as 009. Pin the exact selected mailbox
-- and reserve priority from the registered class, independent of profile name.
create or replace function hm_private.pin(category text, limits jsonb) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
declare
 s text := current_setting('hodeconnect.scope',true);
 org text := split_part(s,'/',1)||'/'||split_part(s,'/',4);
 keys text[]; k text; v jsonb; price jsonb := limits->('application/'||s)->'tariff';
begin
 select array_agg(x order by x) into keys from jsonb_object_keys(limits) x;
 if (s<>'' and (category in ('accounts','alerts','billing') or category ~ '^v2-(identity|transactional|notification)-[a-f0-9]{64}$') and cardinality(keys)=5
     and limits ?& array['application/'||s,'organization/'||org,'project/'||org||'/'||split_part(s,'/',2)]
     and exists(select 1 from unnest(keys) b where b='sender/'||org||'/'||right(b,64) and right(b,64) ~ '^[a-f0-9]{64}$')
     and exists(select 1 from unnest(keys) b where b='provider/sink/'||org or b ~ '^provider/ses/[0-9]{12}/[a-z]{2}-[a-z]+-[0-9]+$')
     and price->>'currency'='USD' and price->>'revision' ~ '^[a-z][a-z0-9-]{0,47}$'
     and (price->>'recipientMicros')::int between 1 and 1000000000
     and (price->>'kibMicros')::int between 0 and 1000000000) is not true
 then raise exception 'Invalid capacity binding'; end if;
 foreach k in array keys loop
   v := limits->k;
   if (v->'tariff'=price and (v->>'second')::int between 1 and 10000
       and (v->>'day')::int between 1 and 10000000 and (v->>'concurrent')::int between 1 and 10000
       and (v->>'monthlyMicros')::bigint between 1 and 9007199254740991
       and (v->>'authSlots')::int between 0 and least((v->>'second')::int,(v->>'day')::int,(v->>'concurrent')::int)-1) is not true
   then raise exception 'Invalid capacity policy'; end if;
   insert into hm_private.pool(bucket,policy) values(k,v) on conflict do nothing;
   if not exists(select 1 from hm_private.pool where bucket=k and policy=v)
   then raise exception 'Inconsistent capacity policy'; end if;
 end loop;
 insert into hm_private.dispatch_policy as d values(s,category,keys)
 on conflict(scope,profile) do update set buckets=excluded.buckets where d.buckets<>excluded.buckets;
end $$;

create or replace function public.hm_publish(profiles jsonb, initialize_only boolean default false) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare s text := current_setting('hodeconnect.scope',true); item record;
begin
 if coalesce(s,'')='' or profiles is null or jsonb_typeof(profiles)<>'object' or profiles='{}'
 then raise exception 'Missing dispatch profiles'; end if;
 if initialize_only and exists(select 1 from hm_private.dispatch_policy where scope=s) then return; end if;
 for item in select * from jsonb_each(profiles) order by key loop
   perform hm_private.pin(item.key,item.value);
 end loop;
 delete from hm_private.dispatch_policy where scope=s and not (profiles ? profile);
end $$;

create or replace function public.hm_reserve(s text, id text, msg text, category text, at_time timestamptz,
 limits jsonb, tariff jsonb, size_bytes int, cost bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare
 k text; keys text[]; p hm_private.pool; billed bigint;
 -- Full hours above the boundary plus the partial oldest hour give an exact sliding day.
 boundary timestamptz := at_time-interval '24 hours';
 next_hour timestamptz := date_trunc('hour',boundary,'UTC')+interval '1 hour';
 headroom int; period_start date := date_trunc('month',at_time at time zone 'UTC')::date;
begin
 if s is distinct from current_setting('hodeconnect.scope',true) then raise exception 'Invalid scope'; end if;
 select array_agg(x order by x) into keys from jsonb_object_keys(limits) x;
 if cardinality(keys) is distinct from 5 or not exists(
   select 1 from hm_private.dispatch_policy where scope=s and profile=category and buckets=keys)
 then raise exception 'Invalid capacity binding'; end if;
 if (size_bytes between 1 and 131072 and tariff=limits->('application/'||s)->'tariff'
    and cost=(tariff->>'recipientMicros')::bigint+((size_bytes+1023)/1024)*(tariff->>'kibMicros')::bigint) is not true
 then raise exception 'Invalid dispatch cost'; end if;
 -- Only the offline combined role can publish and dispatch with a virtual clock.
 if at_time is null or not isfinite(at_time) or
   (abs(extract(epoch from clock_timestamp()-at_time))>2 and not has_function_privilege(
      coalesce(nullif(current_setting('role'),'none'),session_user::text),
      'public.hm_publish(jsonb,boolean)','EXECUTE'))
 then raise exception 'Invalid dispatch time'; end if;
 perform 1 from public.hm_message m where m.scope=s and m.id=msg and coalesce(m.v2->>'capacity',m.profile)=category
   and state in ('queued','scheduled','retry_wait') and due<=at_time and deadline>at_time
   and not content_revoked and payload is not null for update;
 if not found or exists(select 1 from hm_private.attempt a left join hm_private.resolution r using(attempt)
   where a.scope=s and a.message_id=msg and r.attempt is null)
 then raise exception 'Invalid dispatch attempt'; end if;
 foreach k in array keys loop
   select * into strict p from hm_private.pool where bucket=k for update;
   if p.policy <> limits->k then raise exception 'Changed capacity policy'; end if;
   headroom := case when category='accounts' or category like 'v2-identity-%' then 0 else (p.policy->>'authSlots')::int end;
   select spent into billed from hm_private.monthly where bucket=k and period=period_start;
   billed := coalesce(billed,0)+coalesce((select spent from hm_private.opening where bucket=k and period=period_start),0);
   if p.outstanding >= (p.policy->>'concurrent')::int - headroom
     or billed+p.held+cost > (p.policy->>'monthlyMicros')::bigint
     or exists(select 1 from hm_private.usage where bucket=k and created>at_time-interval '1 second'
       order by created desc offset ((p.policy->>'second')::int-headroom-1) limit 1)
     or (select coalesce(sum(total),0) from hm_private.hourly where bucket=k and hour_start>=next_hour)
       + (select count(*) from hm_private.usage where bucket=k and created>boundary and created<next_hour)
       >= (p.policy->>'day')::int-headroom
     then return false;
   end if;
 end loop;
 insert into hm_private.attempt values(s,id,msg,category,at_time,keys,tariff,size_bytes,cost);
 insert into hm_private.usage select unnest(keys),at_time,id;
 insert into hm_private.hourly as h select unnest(keys),date_trunc('hour',at_time,'UTC'),1
 on conflict(bucket,hour_start) do update set total=h.total+1;
 update hm_private.pool set held=held+cost,outstanding=outstanding+1 where bucket=any(keys);
 return true;
end $$;

-- Explicit v2-only approval. Legacy unsigned/check-only rows must not
-- be mistaken for a reviewed decision when re-opening a stopped identity.
alter table public.hm_binding add column flexible boolean not null default false,
 add constraint hm_binding_limits check(not flexible or monthly is null);
create or replace function public.hm_order_binding() returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
declare checking constant text:='check'; active_mode constant text:='active';
 prior public.hm_binding%rowtype; stopped bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.scope,0));
 select * into prior from public.hm_binding where scope=new.scope order by generation desc limit 1;
 select coalesce(max(revision),0) into stopped from public.hm_control where scope=new.scope and action='stop';
 if new.after_stop<>stopped then raise exception 'Stale stop decision';end if;
 if new.after_stop>0 and new.mode=active_mode and prior.mode=checking and (
    prior.expires<=clock_timestamp() or prior.proposal<>new.proposal or prior.epoch<>new.epoch or prior.identity_context<>new.identity_context
    or prior.pair<>new.pair or exists(select from jsonb_array_elements(new.identities) i
       where not exists(select from public.hm_probe p where p.scope=new.scope and p.generation=prior.generation
       and p.credential=i->>'key' and p.certificate=i->>'certificate' and p.completed between clock_timestamp()-interval '10 minutes' and clock_timestamp()))) then
   raise exception 'Unverified recovery';
 end if;
 if (new.after_stop>coalesce(prior.after_stop,0) and
       (new.epoch<=coalesce(prior.epoch,0) or new.mode<>checking or (new.monthly is null and not new.flexible)))
    or exists(select from jsonb_array_elements(new.identities) i
       join public.hm_control c on c.scope=new.scope and c.credential_id in (i->>'key',i->>'certificate'))
    or (new.after_stop>0 and exists(
      select from public.hm_binding b cross join lateral jsonb_array_elements(b.identities) x
      cross join lateral jsonb_array_elements(new.identities) y
      where b.scope=new.scope and b.after_stop<new.after_stop
      and (x->>'key'=y->>'key' or x->>'certificate'=y->>'certificate'))) then
   raise exception 'Stopped identity';
 end if;
 if new.generation<>coalesce(prior.generation,0)+1
    or new.epoch<prior.epoch or new.revision<prior.revision
    or (new.revision=prior.revision and new.proposal<>prior.proposal)
    or (new.pair is distinct from prior.pair and exists(select from public.hm_binding where scope=new.scope and pair=new.pair))
    or new.expires<=clock_timestamp() or new.expires>clock_timestamp()+interval '24 hours' then
  raise exception 'Stale access generation';
 end if;
 return new;
end $$;

-- Aggregate only. Report readers never receive a destination tag.
create function public.hm_rule_usage(filters jsonb, measure text, by_recipient boolean, seconds int, period text, zone text)
returns numeric language sql stable security definer set search_path=pg_catalog as $$
 with w as (select case when seconds is not null then now()-make_interval(secs=>seconds)
 else date_trunc(period,now(),zone) end boundary),
 amounts as (
 select case when by_recipient then m.recipient end recipient_group,
 sum(case when measure='micros' then a.micros else 1 end) used
 from public.hm_message m left join public.hm_ledger a on measure<>'accepted' and a.scope=m.scope and a.message_id=m.id cross join w
 where m.scope=current_setting('hodeconnect.scope',true)
 and coalesce(m.v2 - array['capacity','assets'],jsonb_build_object('mode','legacy','senderProfile',m.profile,'class',
 case m.profile when 'accounts' then 'identity' when 'billing' then 'transactional' else 'notification' end)) @> filters
 and (measure='accepted' and (m.admitted>boundary or seconds is null and m.admitted=boundary)
 or measure in ('sent','micros') and a.attempt is not null and (a.outcome is null or a.outcome='debit' and (a.created>boundary or seconds is null and a.created=boundary)))
 group by 1)
 select coalesce(max(used),0) from amounts
$$;
revoke all on function public.hm_rule_usage from public;

commit;
