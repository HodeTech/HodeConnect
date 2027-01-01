-- Separate owner-installed control schema. No product role may change the ledger.
BEGIN;
CREATE SCHEMA hc_control;
REVOKE ALL ON SCHEMA hc_control FROM PUBLIC;
CREATE FUNCTION hc_control.valid_digest(value text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path=pg_catalog
AS $$ SELECT value COLLATE "C" ~ '^[a-f0-9]{64}$' $$;
REVOKE ALL ON FUNCTION hc_control.valid_digest(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hc_control.valid_digest(text) TO hc_inventory;
-- One ordered list defines both the allowed values and the next legal step.
CREATE FUNCTION hc_control.change_phases() RETURNS text[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog
AS $$ SELECT ARRAY['prepare','close','install','verify','witness','committed'] $$;
REVOKE ALL ON FUNCTION hc_control.change_phases() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hc_control.change_phases() TO hc_inventory;
CREATE TABLE hc_control.changes(
 generation bigint PRIMARY KEY CHECK(generation BETWEEN 1 AND 2147483647),
 operation uuid UNIQUE NOT NULL,
 digest text UNIQUE NOT NULL CHECK(hc_control.valid_digest(digest)),
 phase text NOT NULL CHECK(phase=ANY(hc_control.change_phases())),
 updated timestamptz NOT NULL DEFAULT clock_timestamp());
-- Only the release owner may seed an already committed inventory. The
-- inventory controller must walk every stage, even after an interrupted run.
CREATE FUNCTION hc_control.guard_change() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE phases CONSTANT text[] := hc_control.change_phases();
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.phase=phases[1] OR (NEW.phase=phases[cardinality(phases)] AND (current_user='hm_migrator' OR current_setting('is_superuser')='on')) THEN
     RETURN NEW;
   END IF;
 ELSIF NEW.phase=phases[array_position(phases,OLD.phase)+1] THEN
   RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Invalid inventory phase' USING ERRCODE='23514';
END $$;
REVOKE ALL ON FUNCTION hc_control.guard_change() FROM PUBLIC;
CREATE TRIGGER guard_change BEFORE INSERT OR UPDATE ON hc_control.changes
FOR EACH ROW EXECUTE FUNCTION hc_control.guard_change();
CREATE TABLE hc_control.retired(
 instance text NOT NULL,
 epoch bigint NOT NULL,
 PRIMARY KEY(instance,epoch));
CREATE TABLE hc_control.removed(
 digest text PRIMARY KEY CHECK(hc_control.valid_digest(digest)));
GRANT USAGE ON SCHEMA hc_control TO hc_inventory,hc_supervisor;
GRANT SELECT,INSERT ON hc_control.changes,hc_control.retired,hc_control.removed TO hc_inventory;
GRANT UPDATE(phase,updated) ON hc_control.changes TO hc_inventory;
GRANT SELECT ON hc_control.changes TO hc_supervisor;
-- The timer is never a publisher. Only the installation owner records a
-- reviewed envelope. Grant each isolated login schema USAGE and EXECUTE on
-- renew_lease (r- login) OR confirm_lease (c- login), never both. No table grants.
CREATE TABLE hc_control.renewals(
 login name PRIMARY KEY CHECK(login::text ~ '^r-hc_[a-f0-9]{20}$'),
 scope text UNIQUE NOT NULL,
 approval text UNIQUE NOT NULL CHECK(hc_control.valid_digest(approval)),
 inventory text NOT NULL REFERENCES hc_control.changes(digest),
 epoch int NOT NULL CHECK(epoch>0),
 route text NOT NULL CHECK(hc_control.valid_digest(route)),
 continuity text NOT NULL CHECK(hc_control.valid_digest(continuity)),
 revision bigint NOT NULL CHECK(revision>=0),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until))
);
-- A single pending confirmation per scope. Both controllers independently
-- verify the signed packet and primary readback before committing.
CREATE TABLE hc_control.confirmations(
 login name PRIMARY KEY REFERENCES hc_control.renewals(login) ON DELETE CASCADE,
 approval text NOT NULL CHECK(hc_control.valid_digest(approval)),
 binding text NOT NULL CHECK(hc_control.valid_digest(binding)),
 proof text NOT NULL CHECK(hc_control.valid_digest(proof)),
 previous_until timestamptz NOT NULL,
 next_until timestamptz NOT NULL,
 approved_at timestamptz NOT NULL
);
-- No references to service composite types at definition time. The control
-- schema is installed before the first service migration.
CREATE TYPE hc_control.checked_lease AS (inventory text, sequence int, at_time timestamptz,
 epoch int, route text, continuity text, generation int, digest text,
 expires timestamptz, provider_observed timestamptz, revision text, witness jsonb,
 enabled boolean, mode text, valid_until timestamptz, intake timestamptz);
CREATE FUNCTION hc_control.check_lease(grant_pin text, binding_pin text,
 old_end timestamptz, new_end timestamptz, evidence_pin text, confirming boolean)
RETURNS SETOF hc_control.checked_lease
LANGUAGE plpgsql SECURITY DEFINER STRICT SET search_path=pg_catalog AS $$
DECLARE a hc_control.renewals%rowtype; b record; i hc_control.changes%rowtype;
 seen timestamptz; rev bigint; stopped bigint; active_until timestamptz;
 enabled boolean; at_time timestamptz;
BEGIN
 IF session_user::text !~ (CASE WHEN confirming THEN '^c-hc_[a-f0-9]{20}$' ELSE '^r-hc_[a-f0-9]{20}$' END)
   OR pg_is_in_recovery() OR current_setting('transaction_isolation')<>'read committed' THEN
   RAISE EXCEPTION 'Primary required';
 END IF;
 PERFORM pg_advisory_xact_lock_shared(42107,1);
 SELECT * INTO STRICT a FROM hc_control.renewals r
  WHERE r.login=('r-'||substr(session_user::text,3))::name AND r.approval=grant_pin FOR SHARE;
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
 IF new_end<=at_time+interval '5 seconds' OR new_end<active_until+interval '5 seconds' OR EXISTS (SELECT FROM hc_control.retired t
      WHERE t.instance=substr(session_user::text,3) AND t.epoch>=a.epoch)
   OR i.phase<>'committed' OR i.digest<>a.inventory OR b.digest<>binding_pin
   OR b.mode<>'active' OR b.route<>'ses-production' OR b.epoch<>a.epoch
   OR b.continuity IS DISTINCT FROM a.continuity OR coalesce(rev,0)<>a.revision
   OR coalesce(stopped,0)<>b.after_stop OR coalesce((SELECT c.action='pause'
       FROM public.hm_control c WHERE c.scope=a.scope AND c.action IN ('pause','resume')
       ORDER BY c.revision DESC LIMIT 1),false)
   OR seen<=at_time-interval '30 seconds' OR seen>at_time
   OR date_trunc('milliseconds',active_until)<>old_end OR active_until<=at_time OR new_end<=active_until
   OR b.provider_observed IS NULL OR b.provider_observed>at_time
   OR new_end>least(a.valid_until,b.expires,b.provider_observed+interval '300 seconds',at_time+interval '120 seconds')
 THEN RAISE EXCEPTION 'Renewal held'; END IF;
 IF confirming THEN
   INSERT INTO hc_control.confirmations VALUES(a.login,grant_pin,binding_pin,evidence_pin,old_end,new_end,at_time)
    ON CONFLICT(login) DO UPDATE SET
     approval=excluded.approval, binding=excluded.binding, proof=excluded.proof,
     previous_until=excluded.previous_until, next_until=excluded.next_until, approved_at=excluded.approved_at;
 ELSE
   DELETE FROM hc_control.confirmations f WHERE f.login=a.login AND f.approval=grant_pin
     AND f.binding=binding_pin AND f.proof=evidence_pin
     AND f.previous_until=old_end AND f.next_until=new_end AND f.approved_at<=at_time
     AND f.approved_at>at_time-interval '30 seconds';
   IF NOT FOUND THEN RAISE EXCEPTION 'Independent confirmation missing'; END IF;
   -- A conditional UPDATE cannot create a gate or re-enable a stopped gate.
   UPDATE public.hm_gate g SET valid_until=new_end
     WHERE g.scope=a.scope AND g.epoch=a.epoch AND g.route=a.route
     AND g.enabled AND g.valid_until=active_until AND g.valid_until>clock_timestamp();
   IF NOT FOUND THEN RAISE EXCEPTION 'Lease changed'; END IF;
 END IF;
 RETURN QUERY SELECT i.digest,i.generation::int,at_time,a.epoch,a.route,a.continuity,
   b.generation,b.digest,b.expires,b.provider_observed,coalesce(rev,0)::text,
   jsonb_build_object('scope',a.scope,'head',jsonb_build_array(b.generation,b.digest,b.after_stop::text),
     'revision',rev::text,'stopped',stopped::text),enabled,b.mode,active_until,seen;
END $$;
REVOKE ALL ON FUNCTION hc_control.check_lease FROM PUBLIC;
CREATE FUNCTION hc_control.confirm_lease(text,text,timestamptz,timestamptz,text)
RETURNS SETOF hc_control.checked_lease
LANGUAGE sql SECURITY DEFINER STRICT SET search_path=pg_catalog AS $$
 SELECT * FROM hc_control.check_lease($1,$2,$3,$4,$5,true);
$$;
CREATE FUNCTION hc_control.renew_lease(text,text,timestamptz,timestamptz,text)
RETURNS SETOF hc_control.checked_lease
LANGUAGE sql SECURITY DEFINER STRICT SET search_path=pg_catalog AS $$
 SELECT * FROM hc_control.check_lease($1,$2,$3,$4,$5,false);
$$;
REVOKE ALL ON FUNCTION hc_control.confirm_lease,hc_control.renew_lease FROM PUBLIC;
COMMIT;
