-- Apply after canonical 007 with the fleet stopped. Reapply roles.sql.
-- Start the API first to import each configured product once (including
-- unchanged catalog generations). Existing messages keep their original pin.
begin;
create table public.hm_template_version (
  scope text not null references public.hm_stream(scope),
  id text not null check (id ~ '^(custom\.)?[a-z][a-z0-9-]{0,47}$'),
  version integer not null check (version > 0),
  base text not null check (base ~ '^[a-z][a-z0-9-]{0,47}$'),
  definition jsonb not null check (jsonb_typeof(definition)='object'
    and definition ?& array['sender','key','version','allowCopies','engine','variables','placeholders','copy']),
  created_at timestamptz not null default clock_timestamp(),
  actor text not null check (actor='registry' or actor ~ '^[0-9a-f]{64}$'),
  primary key(scope,id,version),
  check (id=base or id like 'custom.%')
);
create index hm_template_roots on public.hm_template_version(scope,base,id) where version=1;
create table public.hm_template_change (
  scope text not null,
  id text not null,
  revision integer not null check (revision > 0),
  latest integer not null,
  active integer,
  state text not null check (state in ('draft','published','disabled','deleted')),
  check ((state='published')=(active is not null)),
  action text not null check (action in ('import','create','save','publish','disable','delete')),
  actor text not null check (actor='registry' or actor ~ '^[0-9a-f]{64}$'),
  changed_at timestamptz not null default clock_timestamp(),
  primary key(scope,id,revision),
  foreign key(scope,id,latest) references public.hm_template_version,
  foreign key(scope,id,active) references public.hm_template_version,
  check (active is null or active<=latest),
  check (action not in ('disable','delete') or active is null),
  check (action not in ('publish','import') or active is not null)
);
alter table public.hm_template_version enable row level security;
alter table public.hm_template_version force row level security;
create policy isolate on public.hm_template_version
  using (scope=current_setting('hodeconnect.scope',true))
  with check (scope=current_setting('hodeconnect.scope',true));
alter table public.hm_template_change enable row level security;
alter table public.hm_template_change force row level security;
create policy isolate on public.hm_template_change
  using (scope=current_setting('hodeconnect.scope',true))
  with check (scope=current_setting('hodeconnect.scope',true));

alter table public.hm_message
  add column template_id text,
  add column template_version integer,
  add column base_pin text,
  add constraint template_binding check (
    (template_id is null and template_version is null and base_pin is null) or
    (template_id is not null and template_version is not null and base_pin is not null
     and base_pin ~ '^[0-9a-f]{64}$' and content_pin is not null)),
  add foreign key(scope,template_id,template_version) references public.hm_template_version;
create index hm_template_pending on public.hm_message(scope,template_id)
  where state in ('scheduled','queued','retry_wait','dispatching') and not content_revoked;
commit;
