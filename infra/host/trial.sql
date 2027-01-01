-- Dedicated pair only. Run once as hm_migrator after inventory.sql.
BEGIN;
CREATE TABLE hc_control.trials (
 operation uuid PRIMARY KEY, approval text UNIQUE NOT NULL,
 inventory text UNIQUE NOT NULL REFERENCES hc_control.changes(digest),
 scope text NOT NULL, epoch int NOT NULL CHECK(epoch>0), route text NOT NULL,
 message text NOT NULL, envelope text NOT NULL, maximum bigint NOT NULL CHECK(maximum>0),
 issued timestamptz NOT NULL, expires timestamptz NOT NULL, spent timestamptz, attempt text UNIQUE,
 result text CHECK(result IS NULL OR hc_control.valid_digest(result)), closed timestamptz, UNIQUE(scope,epoch), UNIQUE(scope,message),
 CHECK(isfinite(issued) AND expires>issued AND expires<=issued+interval '1 hour'),
 CHECK((spent IS NULL)=(attempt IS NULL)),
 CHECK(hc_control.valid_digest(inventory) AND hc_control.valid_digest(approval) AND hc_control.valid_digest(envelope) AND hc_control.valid_digest(route))
);
REVOKE ALL ON hc_control.trials FROM PUBLIC;
CREATE FUNCTION hc_control.trial_target(op uuid, inv text, generation int)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT x.message FROM hc_control.trials x
 WHERE x.operation=op AND x.inventory=inv AND x.epoch=generation
 AND x.scope=current_setting('hodeconnect.scope',true)
 AND x.closed IS NULL AND x.spent IS NULL
 AND clock_timestamp()>=x.issued AND clock_timestamp()<x.expires
 AND EXISTS (SELECT FROM public.hm_message m WHERE m.scope=x.scope AND m.id=x.message
   AND (m.state='queued' AND m.tries=0 OR m.state='dispatching' AND m.tries=1)
   AND NOT m.cancel_requested AND NOT m.content_revoked AND NOT m.secondary AND NOT m.has_copies
   AND m.v2->>'provider'='ses' AND m.v2->>'role'='to' AND m.deadline>clock_timestamp())
 AND inv=(SELECT CASE WHEN c.phase='committed' THEN c.digest END FROM hc_control.changes c ORDER BY c.generation DESC LIMIT 1);
$$;
CREATE FUNCTION hc_control.spend_trial(op uuid, inv text, era int, job text, path_pin text, payload_pin text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 worker_scope CONSTANT text := current_setting('hodeconnect.scope',true);
 x hc_control.trials; gate_end timestamptz; checked_at timestamptz; now_at timestamptz;
BEGIN
 IF pg_is_in_recovery() OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Primary required'; END IF;
 IF NOT pg_try_advisory_xact_lock_shared(42107,1) THEN RAISE EXCEPTION 'Inventory changing'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(worker_scope,0));
 SELECT * INTO STRICT x FROM hc_control.trials t WHERE t.operation=op AND t.inventory=inv
 AND t.epoch=era AND t.scope=worker_scope
 AND t.route=path_pin AND t.envelope=payload_pin AND t.closed IS NULL AND t.spent IS NULL FOR UPDATE;
 SELECT g.valid_until,i.checked INTO STRICT gate_end,checked_at FROM public.hm_gate g JOIN public.hm_ledger l ON l.scope=g.scope
 JOIN public.hm_intake i ON i.scope=g.scope AND i.route=g.route AND i.epoch=g.epoch AND i.healthy
 JOIN public.hm_message m ON m.scope=g.scope AND m.id=x.message AND m.attempt=job
 WHERE m.state='dispatching' AND NOT m.cancel_requested AND g.scope=x.scope AND g.epoch=x.epoch AND g.route=x.route AND g.enabled
 AND l.message_id=x.message AND l.attempt=job AND l.outcome IS NULL AND l.micros<=x.maximum;
 now_at:=clock_timestamp();
 IF hc_control.trial_target(op,inv,era) IS DISTINCT FROM x.message OR now_at>=gate_end
    OR checked_at NOT BETWEEN now_at-interval '30 seconds' AND now_at THEN RAISE EXCEPTION 'Trial held'; END IF;
 UPDATE hc_control.trials SET spent=now_at,attempt=job WHERE operation=op AND spent IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Trial unavailable'; END IF;
 RETURN least(gate_end,x.expires);
END $$;
REVOKE ALL ON FUNCTION hc_control.trial_target,hc_control.spend_trial FROM PUBLIC;
GRANT USAGE ON SCHEMA hc_control TO hm_worker;
GRANT EXECUTE ON FUNCTION hc_control.trial_target,hc_control.spend_trial TO hm_worker;
COMMIT;
