-- Run once as the database owner. Grant only the listed DML to a separate runtime role.
begin;
create table hm_stream (
  scope text primary key,
  key_check text not null,
  sequence bigint not null default 0,
  floor bigint not null default 0
);
create table hm_message (
  scope text not null references hm_stream, id text not null,
  intent text not null, fingerprint text not null, recipient text not null,
  route text not null, profile text not null, priority smallint not null,
  payload bytea, reference text, state text not null, revision integer not null,
  admitted timestamptz not null, changed timestamptz not null,
  due timestamptz not null, deadline timestamptz not null,
  tries integer not null default 0, attempt text, receipt text,
  primary key(scope,id), unique(scope,intent), unique(scope,attempt), unique(scope,route,receipt)
);
create index hm_due on hm_message(scope,priority,due) where state in ('queued','scheduled','retry_wait');
create index hm_admitted on hm_message(scope,admitted);
create index hm_recipient on hm_message(scope,recipient,admitted);
create table hm_event (
  scope text not null, sequence bigint not null, recorded timestamptz not null,
  body jsonb not null, primary key(scope,sequence)
);
create index hm_recorded on hm_event(scope,recorded);
create table hm_suppression (
  scope text not null, recipient text not null, reason text not null,
  created timestamptz not null default now(), primary key(scope,recipient)
);
create table hm_evidence (
  scope text not null, route text not null, event_key text not null,
  message_id text not null, kind text not null,
  primary key(scope,route,event_key),
  foreign key(scope,message_id) references hm_message(scope,id) on delete cascade
);
do $$
declare t text;
begin
  foreach t in array array['hm_stream','hm_message','hm_event','hm_suppression','hm_evidence']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy isolate on %I using (scope = current_setting(''hodeconnect.scope'', true)) with check (scope = current_setting(''hodeconnect.scope'', true))', t);
  end loop;
end $$;
commit;
