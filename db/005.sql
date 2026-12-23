-- Apply while all pre-catalog writers and workers are stopped.
begin;
alter table public.hm_stream
  add column catalog_generation integer not null default 0,
  add column catalog_digest text,
  add constraint hm_catalog_consistent check (
    (catalog_generation = 0 and catalog_digest is null) or
    (catalog_generation > 0 and catalog_digest is not null and catalog_digest ~ '^[0-9a-f]{64}$')
  );
alter table public.hm_message add column content_pin text
  check (content_pin ~ '^[0-9a-f]{64}$');
-- Only digests persist here. Source copy stays in the reviewed deployment bundle.
create table public.hm_catalog_revision (
  scope text not null references public.hm_stream(scope),
  kind text not null check (kind in ('brand','product')),
  revision text not null check (revision ~ '^[a-z][a-z0-9-]{0,47}$'),
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  primary key(scope,kind,revision)
);
alter table public.hm_catalog_revision enable row level security;
alter table public.hm_catalog_revision force row level security;
create policy isolate on public.hm_catalog_revision
  using (scope = current_setting('hodeconnect.scope',true))
  with check (scope = current_setting('hodeconnect.scope',true));
commit;
