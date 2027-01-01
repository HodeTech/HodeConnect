# Delivery, release and rollback

**M4c delivery.** [Hetzner environments, protected build and promotion](../roadmap/phases/04c-platform/delivery.md) extend the local rehearsal below. The read-only verification job now builds a local OCI image. A [separate guarded workflow](../../.github/workflows/release.yml) can publish only after repository controls are enabled. The optional protected approval records a reviewed digest. CI never deploys to production. Before enabling release, provision a read-only `HC_PROTECTION_READ` for the main branch protection endpoint and the equivalent controller read access. Missing evidence, absent mandatory review, missing `synthetic` or administrator bypass stops publication.

## Change lifecycle

1. Open the task in [the phase tracker](../roadmap/README.md). Identify affected contracts, users, data, ownership, acceptance scenarios, failure path and rollback before coding. Record major design choices under `docs/decisions/`. Link superseding decisions instead of silently editing the original reasoning.
2. Implement the smallest independently verifiable behavior. Update tests, versioned schema, integration guidance, migration path and a dated [change record](change-template.md) together. Maintain one location per fact. A short changelog entry points to the detailed record.
3. Run the local checks below. Under the default two-person policy a second reviewer should inspect access, cryptographic library use, sensitive data flow, migration, recovery and supplier changes before production. Record the reviewed revision, actual environment, limitations and any disagreement. Preserve failed evidence and its resolution.
4. For hosted production releases, configure required repository checks, isolated runners and environment approvals. Build one immutable artifact from the reviewed revision with pinned dependencies, inventory, provenance and verification. Promote the same digest across environments. [Hosted checks](../../.github/workflows/verify.yml) are configured in source. Runner behavior and enforcement still require separate evidence.

## Two-host release checks

For M4g, [verify.yml](../../.github/workflows/verify.yml) checks the candidate on pull requests and pushes to `development` and `main`. In a clean checkout after dependency installation and `pnpm build`, run `pnpm exec node scripts/platform/check-candidate.mjs --isolated` to repeat the hosted check. Use a dedicated local Docker daemon with Buildx. Each linux/amd64 build creates its own [docker-container builder](https://docs.docker.com/build/builders/drivers/docker-container/) from the pinned BuildKit image, exports to the local daemon and removes the builder. This requires permission to start build containers and access to the pinned images and dependency sources. The second build explicitly disables layer cache. The workflow leaves the daemon configuration untouched.

On the signing machine also run `pnpm exec node scripts/platform/check-candidate.mjs` without the flag. This exercises the native local builder used for signing. It must support timestamp rewriting and local image export together. Stop if that check fails. Do not replace a signing-machine digest with the CI result. The PR checkout can be a temporary merge. Check the new main revision again after merging.

Before opening a signing window, check the operator workstation without loading any key. Run the following from the reviewed checkout.

```sh
node --input-type=module <<'JS'
import { trustedTool } from "./scripts/trusted-tool.mjs";
for (const name of ["gh", "age", "docker"]) {
  try { console.log(name, trustedTool(name)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
JS
```

A successful shell command can still fail the [signer's tool checks](../../scripts/trusted-tool.mjs). In particular, the launcher directory, resolved binary and its directory must belong to the operator or root and exclude group and other writes. Have the operator provision verified binaries in a supported location such as `/usr/local/bin` on the signing machine. Keep shared package manager permissions and the verifier intact. Check the local Docker endpoint and run the package comparison separately. These workstation checks grant no release authority.

Only the [owner-signed two-host procedure](../roadmap/phases/04g-production/qualification.md#ci-ve-imza-sınırı) authorizes installation on the pair. Keep the optional [hosted image workflow](../../.github/workflows/release.yml) disabled for this route. Its production job verifies an OCI attestation after approval. It never installs the application on either host.

## Release authority

Use a second human reviewer and two independent keys by default. For hosted releases the [explicit single-owner exception](../decisions/0017-production-onboarding.md) substitutes a pinned human, separate signing key, protected PR, checks and manual decisions for a second human. Never claim independent approval for this profile. Protect both environments for `main` only, disable administrator bypass and restrict environment changes to the release authority. Require a reviewer on each environment. In solo mode allow the pinned owner to review their own runs and require that person alone. In dual mode keep self-review disabled.

Keep `HC_RELEASE_ENABLED` off until the [workflow](../../.github/workflows/release.yml) and [host verifier](../../scripts/pull.mjs) have been qualified together. This repository switch alone cannot authorize publication. Set `HC_RELEASE_POLICY` **only in staging**. Its JSON object requires a string `owner` (either `dual` or the positive decimal GitHub user ID in the signed solo plan), Boolean `publish` and Boolean `production`. Start with both false. Only the protected [environment API](https://docs.github.com/en/rest/actions/variables#get-an-environment-variable) supplies this value. An absent or malformed policy blocks the run. Scope the staging secret `HC_PROTECTION_READ` to Administration and Environments read on this repository. Actions, checks and pull requests use the job token for read access. Do not use the SES proof file variable for CI decisions.

Pin the [required checks](https://docs.github.com/en/rest/branches/branch-protection#update-branch-protection) by name and GitHub App ID. Require `synthetic` from Actions (15368) and in solo mode also `SonarCloud Code Analysis` from SonarCloud (12526). Both results must pass before publication. Verify strict updates, administrator enforcement, PR requirement, no deletion or force push. Dual requires at least one independent PR approval, stale review dismissal and approval of the latest push. Solo requires zero required PR approvals and no last-push approval, with the pinned owner as author, merger and staging reviewer. The verifier matches the successful job from `.github/workflows/verify.yml` to the same SHA and check URL. Review the immutable image and evidence before the separate production decision. In solo mode enter exactly `sha256:<64 lowercase hex digits> #<run attempt>` as the approval comment. Multiple relevant decisions stop the run. If evidence is absent or ambiguous, keep publication off and start a clean review.

## Manual management publication

**M4g boundary.** Run [`pnpm test:pair`](../../checks/platform.sh) with Docker, OpenSSL and OpenTofu 1.13.13 (`HC_TOFU` can select the binary). This exercises mock plans and disposable local databases. It does not apply a plan. [Independent platform publication](../roadmap/phases/04g-production/qualification.md) requires a new decision type and verified service supervisors. The commands below retain their current management-only meaning. They cannot certify an empty production platform or enable delivery.

[Decision 0018](../decisions/0018-manual-management.md) permits a private transfer for a single-owner production `management` plan. This route needs read access to GitHub Actions, pull requests, main and check runs. Branch protection, GitHub environments, Actions secrets, registry publication and a GitHub deployment token are unnecessary for this path. The hosted workflow retains all its existing requirements. That management approval cannot release products. [The separate M4f installation](../runbooks/product-release.md) adds a signed inventory and network for a paused installation. Provider activation requires separate evidence.

1. Review and provision the [controller](../../scripts/manual.mjs) separately. Use a trusted Node 22 installation, a locked dependency tree, matching migration bundle, a local Docker daemon, GitHub CLI and age. Disable core dumps. Keep the signing computer, build checkout and destination separate. Never run candidate scripts with access to signing material. In an isolated clean checkout of the merged SHA run `DOCKER_DEFAULT_PLATFORM=linux/amd64 pnpm release:image` and retain its final JSON object as `stage.json`. Transfer the tested image by digest to the trusted exporter. Verify the image ID and the expected source before approving its plan.
2. Use absolute paths to four distinct operator-owned directories (`PINS`, `SIGNING`, `WORK` and `OUT`) with mode 0700 outside source control. Files use 0600. Keep an independently verified copy of the public pins at the destination. Do not source them from the incoming package.

| Directory | Contents |
| --- | --- |
| `PINS` | Read-only `machine` for [bind](../../src/platform/plan.ts), `owner.key` (public Ed25519 PEM), `before.snapshot` (64 lowercase hex characters) from a verified off-host restore and `position.json` with positive `sequence` and `previous` (last observed image hex or JSON null on first install). Reconcile any unresolved attempt before assigning the next sequence. Only the owner's signing device holds `owner.age`, the passphrase-encrypted release key. Store recovery material independently. |
| `SIGNING` | Separate private directory on the owner device, mode `0700`. Contains only the encrypted `owner.age` signing key, mode `0600`. Keep it outside controller pins, package, host and transfer trees. |
| `WORK` | Fresh package directory containing `plan`, `registry` equal to `[]`, `stage.json` and `checks.json`. The last file has four positive integers. `pullRequest` identifies the merged PR, `run` the development push verification, `verification` the main push verification and `attempt` the latter's run attempt. |
| `OUT` | Private transfer area. Each published sequence gets an exclusive directory. Only a complete directory containing a matching `ready` marker can be checked on the host. |

3. Run these commands on the trusted controller. The approval command displays the package and decision, requires an interactive terminal, exact `YAYINLA` confirmation and local decryption. Verify the displayed hashes against independent build, backup and change records. Keep the key and its passphrase on the owner's device. A merge alone never publishes this package.

```sh
umask 077
ulimit -c 0
pnpm release:publish prepare "$PINS" "$WORK"
pnpm release:publish approve "$PINS" "$WORK" "$SIGNING"
pnpm release:publish publish "$PINS" "$WORK" "$OUT"
```

4. Transfer only the resulting numbered directory over the administrative VPN. Keep it read-only to the receiver after transfer. Use the trusted controller on the host to run `node scripts/manual.mjs verify "$HOST_PINS" "$INCOMING"`. The destination needs no private signing key or GitHub access. Reload the same directory through `verifyManual` immediately before handing its `plan`, `d` and `trust` to [deploy](../../scripts/deploy.mjs) with a verified migration-owner connection and the host supervisor. Only the database ledger consumes a decision. A valid package alone cannot unlock panel writes. Never feed the transfer directory to the hosted workflow's activation watcher.
   **Supervisor contract.** Management verification checks the transfer. The site supplies a trusted supervisor to `deploy`. Do not run without this integration. For each phase require independent, fresh evidence bound to the signed decision. Use [receipt](../../scripts/pull.mjs) to check each proof before returning from the supervisor. Never accept a proof supplied by the incoming application. Use unique per-operation files, written atomically by the trusted host. Reject missing, stale, repeated, mismatched or incomplete results. The hosted watcher uses a different authorization path.

   | Phase in [deployment order](../../scripts/deploy.mjs) | Required host evidence |
   | --- | --- |
   | Every phase | Match `operation`, `phase`, `image`, `plan` and numeric `sequence`. Require `result="passed"`, `send=false` and `writable=false`. Keep delivery off. |
   | `preflight` before recording pending | Match `backup`, `preflight`, `stage`, `previous` (including null), `sql`, `build.sql` and `build.revision` to the decision and installed clean build. Require `build.clean=true`. Verify restored snapshot, verified archive and stage against independent records. |
   | `freeze` after pending | Confirm stopped writers and a read-only directory with no unresolved operations before migration. |
   | `verify`, `paused`, `directory`, `panel`, `readonly` | Confirm installed ledger and grants, paused service, current identity sync and independent audit, then HTTPS over staff VPN and read-only behavior. A production management release omits API, feedback and synthetic phases. |
   | `observe` | Measure a complete independent observation window, require integer `seconds >= 900` and `windowComplete=true`. Recheck directory health. Record success before any separate write decision. |

   Failure keeps the service frozen. Reconcile an unresolved sequence against the ledger and host evidence before signing another decision. A local rehearsal does not qualify the external supervisor.

5. Freeze writers before changes. Install only the verified archive into a fresh isolated subdirectory owned by the unprivileged unpacking account. Avoid unpacking at the root of a shared volume. Compare the installed build record with the approved artifact, image revision and SQL bundle. Keep executables read-only and runtime credentials external. Verify migrations, role separation, disabled product logins, empty streams, identity sync, archive lag and the panel. Observe for at least 900 seconds **from the staff VPN**. A missing sample, stale directory or failed supervisor stops the rollout. Preserve the held ledger entry. Reconcile under the controller lock and require a new signed sequence for another attempt.
6. After an observed decision, check the exact ledger entry, a fresh staff directory, archive and outstanding operations under the installation and staff locks. Enable only management writes and record the opening. Confirm staff sign-in and take a second encrypted off-host backup with a verified restore. Follow the [private runbook](../runbooks/private.md#management-network) on failure. Hold writes, preserve evidence and use a fresh signed compatible repair. Never reuse a failed approval or use the manual forward command to roll back.

## Reproducible checks

Run `(umask 077 && pnpm release:image)` on a clean revision to reproduce the private build. [Image verification](../../scripts/image-smoke.mjs) checks the non-root process can load the panel and Keycloak reader with root-owned, group-readable assets. An isolated temporary filesystem also exercises relay initialization, SQLite state and a stopped worker without external networking. The [image recipe](../../infra/delivery/Containerfile) normalizes bundled files only. Keep runtime secret mounts separate and owner-only.

[Local tests](../../scripts/local.mjs) use Docker from `/usr/bin`, `/bin`, `/usr/local/bin` or `/opt/homebrew/bin` in that order. The private planner and manual controller [resolve installed tools](../../scripts/trusted-tool.mjs) under `/usr/bin`, `/usr/local/bin` or `/opt/homebrew/bin`. Check the resolved executable and parent ownership and permissions before the rehearsal. Verify the runner owns trusted installations and the workload cannot replace binaries or their parent paths. Project-local PATH overrides are ignored for these commands.

[The Keycloak rehearsal](../../scripts/keycloak/check.mjs) uses a [disposable realm](../../scripts/keycloak/fixture.mjs), PostgreSQL and a fresh Chrome, Brave or Chromium profile with a virtual authenticator. Reserve 1,300 MiB for the pinned Keycloak container in addition to the browser and database. Only its loopback HTTPS port is published. The test handles the callback in memory and never modifies a real realm or the machine trust store. Do not import the test realm into staging or production.

Prerequisites are Node 22.18+, pnpm 12.18, local Docker, OpenSSL and Python 3.12 with a compatible virtual environment. Keep the virtual environment outside version control.

```sh
pnpm install --frozen-lockfile
python3.12 -m venv .venv
. .venv/bin/activate
python3 -m pip install --require-hashes -r checks/requirements.txt
pnpm verify
pnpm test:integration
pnpm test:console
pnpm test:staff
pnpm test:amazon
pnpm docs:change --base HEAD
pnpm bench:quota
pnpm bench:messaging
pnpm bench:review
pnpm bench:load
pnpm catalog:preview
pnpm catalog:archive
pnpm drill:restore
pnpm drill:pitr
pnpm test:staff:retired
pnpm test:keycloak
pnpm test:prototype
pnpm bench:portal
pnpm bench:browser
(umask 077 && pnpm release:image)
pnpm ses:drill
pnpm release:check
pnpm observe:rules
pnpm observe:check
```

Run [the messaging benchmark](../../scripts/bench-messaging.mjs) on an isolated lab. Record the local hardware, versions, dataset and p50/p95/p99 for the first catalog page over 10,000 published designs and usage across 100 scopes of 10,000 stopped envelopes each. Each case makes 1,000 calls with 20 concurrent readers. Set `HC_BENCH_ENFORCE=1` to fail the command on a missed target. Otherwise inspect both `met` values. This does not measure production capacity.

CI evidence requires `jq`. Use a clean checkout for `pnpm release:image`. Run `pnpm test:staff` (the current `test:portal` suite), `pnpm test:keycloak`, `pnpm test:prototype`, `pnpm bench:browser`, `pnpm test:console` and `pnpm test:integration`. Run `pnpm test:staff:retired` and `pnpm test:amazon` for historical fixtures in sequence with Docker and Chrome or Brave. They use disposable local data and synthetic transport.

`pnpm verify` checks formatting, TypeScript, the structured phase tracker, OpenAPI examples, local observability isolation and signal references, relative links and the PostgreSQL integration suite. `pnpm docs:change --base HEAD` compares uncommitted work, including tracked, staged and new files, with HEAD. On a reviewed branch use the actual comparison commit. A change in implementation needs a corresponding record. Contract or client changes also need integration documentation. The checker tests presence and linkage. A reviewer evaluates factual accuracy. See [contribution rules](../../CONTRIBUTING.md). Benchmark results are advisory and should include hardware and database context.

## Staff schema 002

M4c-03, M4c-05, M4c-08, M4c-09. Apply this after service 010 for installations that include the private portal.

1. Freeze writers, sign-in, directory sync and deployment. Reconcile pending operations. Review every existing administrator against the expanded [role matrix](../roadmap/phases/04c-platform/access.md) and remove obsolete grants before upgrading. Inventory open invitations. Record an independently verified backup and restore test.
2. Use the migration owner and [release ledger](../../scripts/migrations.mjs). Fresh databases need [staff 001](../../db/staff/001.sql) then [002](../../db/staff/002.sql). For retained 001 data apply only 002. Never apply migrations twice or edit ledger history. The migration invalidates sessions and login challenges, cancels unaccepted admin invitations and preserves memberships and audit history. Review and reissue necessary admin invitations. Other outstanding requests from 001 retain the original decision and acceptance checks.
3. Treat position 12 as a historical checkpoint. Keep all writers, panel and directory processes stopped. Continue through [staff 003, service 011, staff 004, service 012, 013, 014 and 015](#m4d-01-and-m4d-06--ordered-upgrade), reapply every bundled grant including [staff grants](../../db/staff/roles.sql), then verify all 19 checksums and the complete bundle digest. Verify the signed plan and machine binding at `schema.service = 15` and `schema.staff = 4`. Start read-only, refresh the directory, sign in again and verify scope, session invalidation and event history before allowing writes.
4. Stop on ambiguity or mismatch. Only switch back to a verified release compatible with the full resulting ledger and the current access controls. Otherwise stay frozen and fix forward. For data loss use [isolated recovery](../runbooks/staff.md#m4c-özel-kurulum), rotate the trust generation and reconcile later revocations before reopening. Never restore old sessions.

## Schema 010 · M4b-02

For a full upgrade follow steps 1–4 of the [deployment procedure](#deployment-order-through-schema-010), then complete only missing migrations through 009 in step 5. Stop before step 5 applies 010. With services and writers stopped and a verified backup, apply [010](../../db/010.sql) exactly once as migration owner. This is the only 010 execution in step 5. If already installed, verify the ledger and schema without replaying the SQL. Allow time for the scope and receipt index. Keep forced RLS. Verify preserved rows have null times and new feedback has a database receipt timestamp. Startup checks all four timestamps, including `hm_message.initial_due` for first eligibility and `acknowledged_at` for direct acceptance. Leave historical gaps null. For the historical 010 build use the matching grants. For current code finish the [ordered M4d upgrade](#m4d-01-and-m4d-06--ordered-upgrade) through 015 first. Then reapply [split role grants](../../db/roles.sql), including the restricted inbox insert, and [report grants](../../db/reports.sql) if using `hm_reports`. Refresh existing installations too. Keep the additive columns and every later decision.

**Historical rollback from 010 to 009 only.** Freeze delivery and stop the fleet. With split roles use only a patched 009 build whose intake startup check accepts the [column-level insert grant](../../db/roles.sql) on `hm_evidence`. The original 009 check expects INSERT on every column. Restoring table-wide INSERT would also let `hm_inbox` write `received_at` directly and override the database receipt clock. Keep the narrow grant. As owner remove the worker’s extra grant with `REVOKE UPDATE (acknowledged_at) ON public.hm_message FROM hm_worker`. Verify all effective privileges against the patched build before restarting. If no compatible build is available, keep delivery frozen and roll forward. Use the matching historical grants when returning to 010. Current grants require 015. The [staff demo](../runbooks/staff.md) is separate from the release artifact.

## HodeConnect 0.7

This section covers the historical naming transition. For current installations defer all grants and restarts until the [ordered upgrade](#m4d-01-and-m4d-06--ordered-upgrade) is complete.

1. Coordinate a maintenance window. Freeze new admissions and outbound transport. Stop all writers, workers, intake and control processes. Keep the previous release, migration hashes, credential revocations, reader keys, scope map, budget history and a verified backup. For a retained canonical 008 database, run [009](../../db/009.sql) once as the migration owner. Earlier bootstrap SQL has been updated to use the new scope setting for new installations. Never replay it over installed migrations or overwrite the old migration ledger. If a retained database predates 008 and still uses the previous scope setting, complete upgrades through 008 with the matching reviewed release and its per-scope reconciliation instructions. Do not mix bootstrap revisions. Switch to the current release at 009 and apply [010](#schema-010--m4b-02) before granting roles or starting services.
2. The new `hodeconnect.scope` setting must be used by all processes. The migration rebinds the fourteen policies, ledger view and seven routines in a transaction. Table names, private role names, provider attempt tags and v1 key derivation stay stable. Combined development logins can keep their names. Revoke table-wide UPDATE on hm_stream and refresh [development grants](../pilot.md), including both 008 tables. Reapply [split grants](../../db/roles.sql) to isolated roles. Check effective columns and ownership at startup. Fresh demos use `hodeconnect`. Keep private roles separate. Verify cross-scope denial, matching budget, key and outstanding work before reopening.
3. Update deployment variables from the previous `HM_` prefix to `HC_` together, including client, operator, secret file and telemetry settings. The service and operator reject any remaining `HM_*` setting, even beside a valid replacement. Confirm private mode explicitly. Never carry a live-send approval into the new deployment. Every product request requires `X-HodeConnect-Expected-Scope`. Rebuild clients and the console from [the current contract](../../contracts/v2.openapi.json).
4. Install the updated scrape config, recorder, alert routing, dashboards and probes together. New series and OpenTelemetry service names use `hodeconnect`. Preserve historical series independently. Confirm synthetic delivery, event replay and independent alert recovery. Never infer a live provider approval from these checks.
5. On mismatch keep traffic frozen. Preserve migrations through 010 and deploy a compatible corrected build. A previous process uses a different scope setting. Never run it against the upgraded database or discard new revocations, publication decisions or settled attempts to restore an old binary.

## Deployment order through schema 010

These historical steps describe the service prefix. Keep all writers stopped until the [current ordered upgrade](#m4d-01-and-m4d-06--ordered-upgrade) is complete. Defer all grants and restarts until the matching final schema is installed.

1. Confirm the database identity, restore point and actual current schema. Fresh databases start at 001. Apply only missing migrations in numeric order. A retained 002 installation needs 003 through 008 from its matching reviewed release and then the current 009 and 010. Inspect `SELECT policyname,qual,with_check FROM pg_policies WHERE schemaname='public' AND tablename='hm_stream'`. Stop if the policy differs from the reviewed lineage. Check available disk, lock timeout and a maintenance window for index builds and the 007 settlement summary backfill. Allow an exclusive write window on the resolution table. Record executed migration digests and completion times in the environment log. The pilot uses this manual procedure. The [private controller](../roadmap/phases/04c-platform/delivery.md) requires its own verified ledger.
2. Pause producers. Drain pilot work before the first activation using the [catalog runbook](../runbooks/catalog.md). Stop the old worker and API fleet. Maintain infrastructure-level send denial. Pre-M2 processes do not honor the controls. Do not rely on a mixed-version rollout. Before 006 reconcile old spend and all dispatching, unknown, submitted and delayed rows. Stop if any outcome is unknown. Require an empty rolling 24-hour usage window for every shared provider bucket. Reconcile current UTC-month spend as described below. A missing policy is never an approval.
3. For a fresh install use the current bootstrap. For retained data use only missing steps from the lineage chosen in step 1. The links illustrate the current bootstrap. Run the additive [controls](../../db/002.sql), [trace and route context](../../db/003.sql), [evidence index](../../db/004.sql), [catalog](../../db/005.sql) and [accounting](../../db/006.sql) as the migration owner.
4. **Existing scopes after 006.** Before starting the new binary, reconcile the complete pre-upgrade scope inventory against the approved registry, including disabled applications. Use `psql -X` as the migration owner. Run this example in one transaction with forced row security active. Replace the sample scope and boolean with each approved pair. Choose one setting before any update. This example covers retained `hodemail.scope` policies through 008. For confirmed `hodeconnect.scope` policies substitute that name in the first `\set`. Never set both. Repeat the two approved-value assignments and both SQL statements per scope. Omitted `sharedSafety` means false only for an approved profile. The final `\gset` requires one returned row and must have no preceding SQL terminator.

   ```sql
   \set ON_ERROR_STOP on
   \set policy_setting 'hodemail.scope'
   BEGIN;
   \set approved_scope 'lab/upgrade/api/development'
   \set approved_safety true
   SELECT set_config(:'policy_setting', :'approved_scope', true);
   UPDATE public.hm_stream SET safety = :'approved_safety'::boolean
    WHERE scope = :'approved_scope' RETURNING scope, safety
   \gset pinned_
   \echo :pinned_scope :pinned_safety
   ```

   Require exactly one matching row and value per scope. Roll back on missing approvals, unexpected scopes or mismatches. Commit only after checking the entire inventory. This one-time step does not enable a disabled application or populate safety tags on old messages. Drain legacy work before switching to shared restrictions. Skip this step on an empty installation. The API pins new scopes at creation. Do not grant runtime roles an update for this step or overwrite an established pin on restart.

   **Imported spend.** With producers and dispatch still stopped, obtain an approved, deduplicated total in USD micro-units per bucket for the current UTC month. Use the exact keys returned by [the capacity and domain mapping](../../src/access/domains.ts) for the approved registry. Include `organization/`, `project/`, `application/`, `provider/` and `sender/`. Aggregate shared keys across all apps once. When there is no approved amount, wait for both an empty UTC billing period and a clear rolling window. Never infer zero from a fresh table.

   As migration owner, begin one transaction using the following `psql` example. Repeat the variable assignments and insert for each distinct approved bucket. Substitute the actual key and integer amount. Check the returned rows against the signed inventory before `COMMIT`. Roll back on duplicates, missing keys, period rollover or discrepancies. Skip the import only with verified zero prior usage.

   ```sql
   \set ON_ERROR_STOP on
   BEGIN;
   \set approved_bucket 'application/lab/upgrade/api/development'
   \set approved_micros 500
   INSERT INTO hm_private.opening(bucket,period,spent)
   VALUES (:'approved_bucket', date_trunc('month', now() AT TIME ZONE 'UTC')::date,
           :'approved_micros'::bigint)
   RETURNING bucket, period, spent;
   ```

   The opening balance reduces monthly capacity separately from dispatch debits. Never insert fabricated attempts, monthly rows or settlement totals. The [upgrade check](../../scripts/upgrade-check.mjs) covers the monthly boundary with a nonzero opening.

5. As owner complete missing [role and key state](../../db/007.sql), [template library](../../db/008.sql) and [scope migration](../../db/009.sql) steps. Follow the [single 010 procedure](#schema-010--m4b-02) above. Use either [development grants](../pilot.md) or [private roles](../runbooks/private.md) and [operator grants](../runbooks/access.md). Check forced policies, DB roles, schema and active registry. The runtime startup rejects missing tables, inactive RLS and control write grants. Keep control and platform credentials off all runtime hosts. Use the same owner for the private schema and definer functions. Apply the current revisions of 006 and 007 only to a clean lab or an approved upgrade from 005. Rebuild disposable development snapshots. A retained earlier 006/007 snapshot requires a separately reviewed forward migration and reconciliation before startup. For a compatible 006 or 007 preserve data, verify the post-006 reconciliation, complete matching steps through 008 and then switch to 009. If 008 is installed, apply 009 without replaying earlier migrations. For a retained 009 apply 010 once and continue through the [ordered upgrade](#m4d-01-and-m4d-06--ordered-upgrade). Plan for the message index and foreign key validation with the fleet stopped. Only after completing 015, refresh the applicable grants and bundle the four OpenAPI files listed in the release rehearsal. Follow the [initial import and rollback checks](../runbooks/catalog.md) only for archived catalog data. Publish capacity bindings, keys and any applicable catalog from the API first, then start matching intake and worker processes with transport blocked. Verify the epoch, primary clock, credential separation and recovery readers before any route lease.

   After publication, compare enabled profiles against `hm_private.pool` and `hm_private.dispatch_policy`. For enabled scopes and retained pins, set `hodeconnect.scope` within a transaction and inspect `SELECT ledger,daily,limits,opening FROM public.hm_window()`. Require the expected policy, matching opening, complete ledger and in-service totals excluding imported spend. Monthly utilization includes the opening. A disabled scope without prior pins still needs step 4 safety verification. Expect a null ledger until authorized activation. Never publish a dummy policy or enable it to satisfy this check.
6. Confirm `hm_unresolved`, `hm_route_receipt` and `hm_evidence_message` are valid. Existing jobs keep null context and the legacy binding. The new binary reads both forms. Never run the old cleanup on these rows. Start the API without worker send permission. Check startup, the active scopes and operator status. Pause the canary service, verify exact retry and new refusal, deny a disposable credential, check the alternate key and sibling app. Start the worker in a contained test setting and verify the pause.
7. Resume only after independent review, then observe one synthetic message, the matching event, cancellation, backlog and logs. Release real traffic only at the appropriate M4 gate.

**Rollback.** Freeze new admissions and transport first. After catalog activation roll forward to a higher generation using known-good content. Retain every applied migration, v2 receipts, cancellation barriers, history, active denial state, outstanding attempts and evidence. Deploy a compatible patched build. If only an older binary is available keep it isolated from credentials and live traffic. Never undo a denial or restore a database backup just to roll back code.

## M2-09 · Signed local build rehearsal

The [workflow](../../.github/workflows/verify.yml) requests read-only repository access for pull requests and pushes to `development` or `main`. It installs tools, runs the checks and compares the change with the pull request base or previous push revision. A new branch push uses the merge base with the default branch, falling back to the empty tree when there is no distinct base so files added in the root commit are checked. CI verifies the pinned Linux pnpm binary and Python wheel hashes. It exercises the short load driver, rule tests, observability lab, previews, [catalog packaging](../runbooks/catalog.md), [isolated recovery](../runbooks/recovery.md) and the clean build plus a separate verification process. There is no publication, provider invocation or deployment job. Prove runner isolation, branch protection, required reviews and check enforcement separately before relying on hosted results.

**012–015 cutover.** Freeze admissions. Drain and reconcile outstanding jobs, including unknown and submitted outcomes. Stop all writers and verify a restorable encrypted backup of the actual starting version. Use 011 / staff 004 before 012, 013 / staff 004 before 014 and the position 18 checkpoint before 015. As owner apply each missing migration from 012 through 015 once, in order. Reapply grants, verify each login and compare message counts, holds, receipt barriers, usage history and control state. A pre-merge 012 with a different checksum requires a reviewed forward migration or a disposable lab rebuild. Never edit an applied ledger or rerun 012. Increase `messaging.revision` on policy, route or catalog removal changes. Start the new API first with transport blocked, then matching workers. Verify grants, identity, probe and usage coverage before restoring traffic. Blocked policy history and older workers must fail closed. After new writes, reconcile forward. Never run an older writer against new envelopes.

1. Use a clean checkout with the frozen installation above. `pnpm release:check` runs [the rehearsal](../../scripts/release.mjs). The script compiles a Git archive of HEAD in a new private directory and creates a canonical JSON package with runtime JavaScript (including the batch handler and notification worker), the [notification vector](../../contracts/notification-vector.json), all fifteen service migrations from 001 through 015, role grants, application metadata, the staff server and assets, four staff migrations and recovery, the four OpenAPI files (`contracts/openapi.yaml` for archived schemas, `contracts/v2.openapi.json` for products, `contracts/staff.openapi.json` for staff and `contracts/templates.openapi.yaml` for templates), catalog examples and reference, pnpm settings and lockfile. The package includes the archived `contracts/catalog/console.json` profile, named and sandbox test route examples and a synthetic SES observation. The local console overlay and browser harness are outside the release. Restore only after matching the complete signed inventory. It inventories snapshot IDs, package IDs and SHA-512 integrity values from both pnpm lock documents, including development dependencies and platform variants. It checks direct specifiers and resolutions against the manifest. Package IDs, snapshot keys and migration paths use UTF-16 code unit order. Preserve that order when comparing signed inventories across locales. The inventory describes locked inputs. Installed files, Python dependencies, container provenance and vulnerability review need separate evidence.
2. The script records the commit, clean state, Node version, creation time, artifact SHA-256 and two public key fingerprints. Separate ephemeral Ed25519 keys attest to the same statement under builder and reviewer roles. This simulates the protocol in one process. No human review, production key, signing service or authorization is involved. Dirty checkouts fail by default. For local development only, `pnpm release:check --allow-dirty` exercises the working tree with `clean=false`. CI and separate verification reject dirty builds.
3. Keep the command's `dir`, `artifact`, `builder` and `reviewer` values separately from the files. Within one hour, from the same clean revision, run `node scripts/release.mjs verify "$dir" "$artifact" "$builder" "$reviewer"`. The verifier recompiles the clean commit and compares the entire canonical package byte for byte. Verify the same bytes at every handoff. Never derive the expected digest or trust anchors from an incoming proof. The verifier accepts only the local exercise policy. A successful run grants no permission to publish or send.
4. The rehearsal reads back the package and checks the inventory and both signatures. It tests rejection of changed bytes, missing or substituted review, altered signed metadata, repeated trust anchors, revision drift, expired or future statements and a correctly signed production decision. Freshly signed packages missing an intermediate migration or containing changed compiled code must also fail. On failure, hold the package and investigate the mismatched revision, inventory, digest, clock or review record. Preserve the prior verified package for a compatible forward repair. Do not regenerate approvals to clear an error.

The two files in `.local/release-…` are owner-read-only for the exercise. A filesystem owner can still replace them. A real release needs independently controlled signing keys, reviewer identity and separation, signed test and rollback evidence, protected artifact storage and provenance, revocation handling and explicit environment approval. [Decision 0007](../decisions/0007-qualification.md) records these boundaries.

## Evidence required per environment

| Level | Minimum proof |
| --- | --- |
| Local | Synthetic fixtures, real SQL and HTTP, negative cases, repeatable commands, changed docs and identified gaps. |
| Staging | Separate account, region, IAM, sender, resource quotas, telemetry, redrive, load, restore and intentional interruption with named approval. |
| Production | Reviewed artifact, migration evidence, release window, canary cap, named operator, rollback trigger and signed decision per product. |
| Expansion | Compare expected and observed recipients, unknowns, delivery lag, safety holds and provider invoice. Verify support coverage before adding critical traffic or an external organization. |

Incident response and rollback belong to [recovery](../runbooks/recovery.md). Future delivery automation should retain the test report and immutable artifact reference for each decision. No release step should require dumping customer payloads.

## M4d-01 and M4d-06 · Ordered upgrade

For a new private database or an upgrade from service 010, follow the [ledger](../../scripts/migrations.mjs) and apply only missing entries. Service 001–010 precede [staff 001](../../db/staff/001.sql) and [002](../../db/staff/002.sql). Retain those twelve entries if already present. The [staff 002 procedure](#staff-schema-002) covers membership review at that intermediate step. Do not start that interim build. With old writers, panel, sync and external admission stopped, verify an off-host recovery point. Append [staff 003](../../db/staff/003.sql), [service 011](../../db/011.sql), [staff 004](../../db/staff/004.sql), [service 012](../../db/012.sql), [013](../../db/013.sql), [014](../../db/014.sql) and [015](../../db/015.sql) in that order, once as migration owner. If 011 is recorded at position 14 and 004 is missing, append staff 004 first. Append service 012 at position 16 once, after staff 004, then 013 at position 17, 014 at position 18 and 015 at position 19. Refresh [split](../../db/roles.sql), [operator](../../db/operator.sql), [report](../../db/reports.sql) and [staff](../../db/staff/roles.sql) grants after the final migration. Never overwrite a recorded checksum. Unreleased PR 4 installations with a different 003 or 011 digest must remain isolated until an owner compares the schema against the reviewed bundle and approves a forward reconciliation. Recreate only expressly disposable fixtures. Confirm positions 13–19, service 15, staff 4, bundle digest and role checks. Service-only deployments apply 011 through 015 after 010. Keep the portal, worker and API closed while reconciling prior controls. A release which ignores the new binding head cannot be used for rollback. [Private setup](../runbooks/private.md) describes signed publication and the hold path.

## M4e-17 · Upgrade from service 011 and staff 004

With writers and transport stopped, verify the backup, all 15 existing ledger checksums and the approved candidate package. For the historical 012 checkpoint append [service 012](../../db/012.sql) at position 16 as migration owner. Current upgrades must continue directly to the [013 checkpoint](#m4f--service-013-and-staff-004), [014](#m5--service-014-and-staff-004) and [015](#m5--service-015-and-staff-004) before grants. For an isolated 012 rehearsal only, use its own historical grants and verify the full ledger, signed plan and bundle. Hold on any mismatch. Rehearse [private activation](../runbooks/private.md#m4e-17--product-activation) separately from management-only publication. Never roll back to a build that ignores v2 receipt, cancellation, template or policy history. Leave transport blocked while preparing a compatible forward repair.


The pre-merge PR 7 revision of 012 adds design actors, operation IDs, expiry checks and indexes. If an earlier candidate checksum is already recorded, halt. Recreate only disposable labs. Preserve other data and require a separately reviewed forward migration for that exact ledger. The staff panel needs column-level `UPDATE(state,result)` on `staff.operation` for operation receipts. Recheck with the restricted roles including a negative asset-promotion control for `hm_operator`. The clean release compiler uses a fresh copy of the frozen offline dependency graph. Prime the matching pnpm store with the locked install before running the rehearsal. An incomplete offline store must fail the build.

Use the pinned `pnpm release:check` and `pnpm release:image` commands. A direct Node launch of the clean build also requires `HC_RELEASE_PNPM` set to the absolute executable from the independently verified distribution. Both workflows pass that path from the checked archive. The executable and its directory must belong to the runner or root and must deny group and other writes. The build refuses a launcher inside the checkout or a version that differs from `packageManager`.

## M4f · Service 013 and staff 004

Keep writers, admissions, staff, transport and intake stopped across the historical checkpoints. Verify the encrypted backup and all existing ledger checksums. At position 16 do not install the current grants or start services yet. Append [013](../../db/013.sql) exactly once at position 17 as migration owner. Leave grants and startup until after 015. Freeze on disagreement. Preserve intent and provider evidence and repair forward with compatible code. Never restart a 012 writer over a recorded cancellation.

## M5 · Service 014 and staff 004

While stopped, verify all 17 previous checksums and a restorable encrypted backup. Apply [014](../../db/014.sql) once as owner at position 18. Allow for the partial index build on messages. Keep all roles stopped until the next step.

## M5 · Service 015 and staff 004

Drain the old senders and reconcile outstanding attempts, unknowns, submitted messages, holds and late evidence before changing the inventory. Freeze all writers and intake. Verify the off-host recovery point and the first 18 ledger checksums. Apply [015](../../db/015.sql) once as owner at position 19. Budget for the message index. Reapply all grants in [bundle order](../../scripts/migrations.mjs) including the worker's bounded receipt cleanup and TLS reporting functions. Verify scope isolation, column grants, delivery evidence, stream activity and cancellation under each login. Sign a matching service 15 and staff 4 plan. The internal message format stays at 13. The management-only plan cannot turn on delivery.

Start closed. Validate the [provider inventory and tests](../runbooks/zoho.md), the original SES lease, the new listener and any archived development decisions before considering traffic. With the same inventory, revert routing through a new reviewed revision. Do not replace credentials or remove intake while work is outstanding. On a release failure keep delivery frozen and repair forward with a compatible bundle. Never run an older worker against provider-pinned jobs. Use [isolated recovery](../runbooks/recovery.md) for restore and reconcile all external effects before reopening.

### Staff 1.4.0 upgrade

Use the [015 procedure](#m5--service-015-and-staff-004) above. Only a matching 015 checksum is compatible. An earlier PR build with a different 015 must be rebuilt in a disposable lab or upgraded by a separately reviewed forward migration with writers stopped. Never overwrite an applied checksum. For an identical 015 with updated grants, stop services, verify the recovery point and use the new signed package and [deployment runner](../../scripts/deploy.mjs) to apply the complete grant bundle including [reports.sql](../../db/reports.sql). Verify the recorded bundle digest before startup. Manually applying one SQL file leaves deployment metadata stale. Verify that only the reporting login among runtime roles can execute `public.hm_trace(text,text[],integer,text)`. Check an authorized scope and a denied role. Do not grant direct recipient, payload or address access.

Sender lookup needs no new secret. To enable exact recipient lookup for an approved scope, mount **only** the matching base64url `recipient` subkey from the scope's existing [intake material](../../src/access/vault.ts) at `$HC_STAFF_DIR/recipient-search/<organization>/<project>/<application>/<environment>`. Use a restricted read-only mount with a private directory and a regular 0600 file. Never copy the root, full intake bundle or payload keys. Restart and verify against a known synthetic receipt in an isolated rehearsal. A different scope's well-formed key would give false negatives. Leave the file absent to disable recipient lookup. Remove the mount and restart to withdraw it.

To revert this staff change, stop staff, unmount the lookup files, revoke execute on function `public.hm_trace(text,text[],integer,text)` from `hm_reports` as owner, then restore the previous compatible 015 staff package and its complete grant bundle. The unused four-argument function may remain with no runtime grant. If the prior build expects a different 015 checksum, stop and reconcile forward. Recheck login and ID lookup. Keep all accepted records. The additional internal sender identifier does not select a route or require a product change.

### M6 · REST v2 extensions and staff 1.5.0

Keep service schema 015, staff schema 004 and message format 13. Check the ledger and [M5 prerequisites](#m5--service-015-and-staff-004) on older installations. Deploy the matching portal, API and staff contract together. Verify the 1.5.0 credential view before enabling either flag. Strict 1.4.0 consumers may reject the new fields. The product contract revision is 2.1.0. Refresh the [source and contract pins](../integrations/compatibility.md) in each consumer. Keep both optional features disabled while checking existing single-message receipts, polling and credential revocation.

[Batch](../integrations/batch.md) needs a reviewed registry and renewed binding for the relevant writer. [Signed notifications](../runbooks/notifications.md) need a dedicated reader, private approved egress, an independent service process, disk and an authenticated consumer. Confirm the [operator checks](../runbooks/notifications.md#başlatma) on the target infrastructure and rehearse recovery before enabling either feature. The ordinary API and mail worker do not start a notification worker. For rollback, stop notification workers and new batch submissions first. Reconcile pending deliveries with each product reader and outstanding admissions by original item key. Remove relay credentials and all `notifications` and `batch` fields. Test loading the revised registry with the previous binary before switching. Roll back consumer pins, staff contract, portal and API as a compatible set. The relay SQLite checkpoint is separate from the unchanged PostgreSQL schemas. Follow the [rollback procedure](../runbooks/notifications.md#eski-sürüme-dönüş) for a newly signed compatible registry and bindings with at most five product pairs per set. Probe all pairs before reactivation. Resume notifications only with matching state or a reconciled new generation and a fresh state directory. Keep the product feed and recipient evidence intact.

### M7 · REST v2 2.2.0 and staff 1.6.0

Keep schema 015, staff 004 and message format 13. Pin the matching API, worker, portal and generated contracts. Test strict enum readers before introducing `marketing`. Deploy with commercial sending closed. Follow the [separate scope and proof procedure](../runbooks/commercial.md) before activating a route. Before rollback, inventory every scope against its authoritative registry and compare each `hm_stream.key_check` with the [expected verifier](../../src/storage/transaction.ts) in isolation. Merely starting the API can initialize a `v1-commercial` stream. Even an empty commercial stream rules out the previous binary. Never rewrite or delete its verifier. Only if no such stream, grants or new records exist, remove the unused commercial registry entries, validate startup offline and roll back the bundle together. Otherwise pause that scope, allow in-flight workers to record their outcomes before any planned restart, [reconcile the independent access witness](../runbooks/commercial.md) and restart API and worker pools, verify readers, cancellation and feedback, reconcile in-flight work and deploy a compatible forward fix. Never convert commercial messages into service traffic.

### Dedicated platform publication

Use the [dedicated controller and review procedure](../roadmap/phases/04g-production/qualification.md) for a separately approved, empty installation. Keep the controller independent from the candidate. A successful synthetic run never opens management writes, product ingress or outbound delivery.

## M4g · Staff 1.7.0 and dedicated pair

Product REST v2 stays at 2.2.0. Deploy [staff 1.7.0](../runbooks/staff.md#dedicated-pair-overview), its assets and the collector as a matched set. Preserve the M7 service 015 and staff 004 baseline. With writers stopped and a verified backup, follow the [control ledger order](../roadmap/phases/04g-production/qualification.md) before installation. Validate `pnpm test:pair`, `pnpm observe:pair`, `pnpm test:portal`, `pnpm drill:restore` and `pnpm drill:pitr`. The pair controller records pending before its preflight. A failure there consumes the release decision. Keep traffic disabled, reconcile both ledgers and obtain fresh approval. Never replay an earlier controller against a newer ledger. Use an explicitly compatible signed forward fix or [isolated recovery](../runbooks/recovery.md).
