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
GRANT USAGE ON SCHEMA hc_control TO hc_inventory,hc_supervisor,hm_platform;
GRANT SELECT,INSERT ON hc_control.changes,hc_control.retired,hc_control.removed TO hc_inventory;
GRANT UPDATE(phase,updated) ON hc_control.changes TO hc_inventory;
GRANT SELECT ON hc_control.changes TO hc_supervisor,hm_platform;
COMMIT;
