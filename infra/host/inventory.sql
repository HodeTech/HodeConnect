-- Separate owner-installed control schema. No product role may change the ledger.
BEGIN;
CREATE SCHEMA hc_control;
REVOKE ALL ON SCHEMA hc_control FROM PUBLIC;
CREATE TABLE hc_control.changes(
 generation bigint PRIMARY KEY CHECK(generation BETWEEN 1 AND 2147483647),
 operation uuid UNIQUE NOT NULL,
 digest text UNIQUE NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
 phase text NOT NULL CHECK(phase IN ('prepare','close','install','verify','witness','committed')),
 updated timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE hc_control.retired(
 instance text NOT NULL,
 epoch bigint NOT NULL,
 PRIMARY KEY(instance,epoch));
CREATE TABLE hc_control.removed(
 digest text PRIMARY KEY CHECK(digest ~ '^[a-f0-9]{64}$'));
GRANT USAGE ON SCHEMA hc_control TO hc_inventory,hc_supervisor;
GRANT SELECT,INSERT ON hc_control.changes,hc_control.retired,hc_control.removed TO hc_inventory;
GRANT UPDATE(phase,updated) ON hc_control.changes TO hc_inventory;
GRANT SELECT ON hc_control.changes TO hc_supervisor;
-- The timer is never a publisher. Only the installation owner records a
-- reviewed envelope. Grant each isolated login schema USAGE and EXECUTE on
-- renew_lease only. No table grants and no hm_lease execution for this login.
CREATE TABLE hc_control.renewals(
 login name PRIMARY KEY CHECK(login::text ~ '^r-hc_[a-f0-9]{20}$'),
 scope text UNIQUE NOT NULL,
 approval text UNIQUE NOT NULL CHECK(approval ~ '^[a-f0-9]{64}$'),
 inventory text NOT NULL REFERENCES hc_control.changes(digest),
 epoch int NOT NULL CHECK(epoch>0),
 route text NOT NULL CHECK(route ~ '^[a-f0-9]{64}$'),
 continuity text NOT NULL CHECK(continuity ~ '^[a-f0-9]{64}$'),
 revision bigint NOT NULL CHECK(revision>=0),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until))
);
-- No references to service composite types at definition time. The control
-- schema is installed before the first service migration.
CREATE FUNCTION hc_control.renew_lease(grant_pin text, binding_pin text,
 previous_until timestamptz, next_until timestamptz)
RETURNS TABLE (inventory text, sequence int, at_time timestamptz,
 epoch int, route text, continuity text, generation int, digest text,
 expires timestamptz, provider_observed timestamptz, revision text, witness jsonb,
 enabled boolean, mode text, valid_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER STRICT SET search_path=pg_catalog AS $$
DECLARE a hc_control.renewals%rowtype; b record; i hc_control.changes%rowtype;
 seen timestamptz; rev bigint; stopped bigint; active_until timestamptz;
BEGIN
 IF pg_is_in_recovery() OR current_setting('transaction_isolation')<>'read committed' THEN
   RAISE EXCEPTION 'Primary required';
 END IF;
 PERFORM pg_advisory_xact_lock_shared(42107,1);
 SELECT * INTO STRICT a FROM hc_control.renewals r
  WHERE r.login=session_user AND r.approval=grant_pin FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended(a.scope,0));
 PERFORM set_config('hodeconnect.scope',a.scope,true);
 SELECT * INTO STRICT i FROM hc_control.changes c ORDER BY c.generation DESC LIMIT 1;
 SELECT * INTO STRICT b FROM public.hm_binding x WHERE x.scope=a.scope ORDER BY x.generation DESC LIMIT 1;
 SELECT max(c.revision),max(c.revision) FILTER (WHERE c.action='stop') INTO rev,stopped
   FROM public.hm_control c WHERE c.scope=a.scope;
 SELECT h.checked INTO STRICT seen FROM public.hm_intake h
   WHERE h.scope=a.scope AND h.route=a.route AND h.epoch=a.epoch AND h.healthy;
 SELECT g.valid_until,g.enabled INTO STRICT active_until,enabled FROM public.hm_gate g
   WHERE g.scope=a.scope AND g.route=a.route AND g.epoch=a.epoch AND g.enabled;
 at_time:=clock_timestamp();
 IF i.phase<>'committed' OR i.digest<>a.inventory OR b.digest<>binding_pin
   OR b.mode<>'active' OR b.route<>'ses-production' OR b.epoch<>a.epoch
   OR b.continuity IS DISTINCT FROM a.continuity OR coalesce(rev,0)<>a.revision
   OR coalesce(stopped,0)<>b.after_stop OR coalesce((SELECT c.action='pause'
       FROM public.hm_control c WHERE c.scope=a.scope AND c.action IN ('pause','resume')
       ORDER BY c.revision DESC LIMIT 1),false)
   OR seen<=at_time-interval '30 seconds' OR seen>at_time
   OR date_trunc('milliseconds',active_until)<>previous_until OR active_until<=at_time OR next_until<=active_until
   OR b.provider_observed IS NULL OR b.provider_observed>at_time
   OR next_until>least(a.valid_until,b.expires,b.provider_observed+interval '300 seconds',at_time+interval '120 seconds')
 THEN RAISE EXCEPTION 'Renewal held'; END IF;
 -- A conditional UPDATE cannot create a gate or re-enable a stopped gate.
 UPDATE public.hm_gate g SET valid_until=next_until
   WHERE g.scope=a.scope AND g.epoch=a.epoch AND g.route=a.route
   AND g.enabled AND g.valid_until=active_until AND g.valid_until>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Lease changed'; END IF;
 RETURN QUERY SELECT i.digest,i.generation::int,at_time,a.epoch,a.route,a.continuity,
   b.generation,b.digest,b.expires,b.provider_observed,coalesce(rev,0)::text,
   jsonb_build_object('scope',a.scope,'head',jsonb_build_array(b.generation,b.digest,b.after_stop::text),
     'revision',rev::text,'stopped',stopped::text),enabled,b.mode,active_until;
END $$;
REVOKE ALL ON FUNCTION hc_control.renew_lease FROM PUBLIC;
COMMIT;
