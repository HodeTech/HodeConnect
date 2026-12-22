# Delivery, release and rollback

## Change lifecycle

1. Open the task in [the phase tracker](../roadmap/README.md). Identify affected contracts, users, data, ownership, acceptance scenarios, failure path and rollback before coding. Record major design choices under `docs/decisions/`. Link superseding decisions instead of silently editing the original reasoning.
2. Implement the smallest independently verifiable behavior. Update tests, versioned schema, integration guidance, migration path and a dated [change record](change-template.md) together. Maintain one location per fact. A short changelog entry points to the detailed record.
3. Run the local checks below. A second reviewer should inspect access, cryptographic library use, sensitive data flow, migration, recovery and supplier changes before production. Record the reviewed revision, actual environment, limitations and any disagreement. Preserve failed evidence and its resolution.
4. Before production, configure required repository checks, isolated runners and environment approvals. Build one immutable artifact from the reviewed revision with pinned dependencies, inventory, provenance and verification. Promote the same digest across environments. [Hosted checks](../../.github/workflows/verify.yml) are configured in source. Runner behavior and enforcement still require separate evidence.

## Reproducible checks

Prerequisites are Node 22.18+, pnpm 12.18, local Docker, OpenSSL and Python 3.12 with a compatible virtual environment. Keep the virtual environment outside version control.

```sh
pnpm install --frozen-lockfile
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r checks/requirements.txt
pnpm verify
pnpm docs:change --base HEAD
pnpm bench:quota
pnpm bench:review
pnpm bench:load
pnpm catalog:preview
pnpm catalog:archive
pnpm drill:restore
pnpm release:check
pnpm observe:rules
pnpm observe:check
```

`pnpm verify` checks formatting, TypeScript, the structured phase tracker, OpenAPI examples, local observability isolation and signal references, relative links and the PostgreSQL integration suite. `pnpm docs:change --base HEAD` compares uncommitted work, including tracked, staged and new files, with HEAD. On a reviewed branch use the actual comparison commit. A change in implementation needs a corresponding record. Contract or client changes also need integration documentation. The checker tests presence and linkage. A reviewer evaluates factual accuracy. See [contribution rules](../../CONTRIBUTING.md). Benchmark results are advisory and should include hardware and database context.

## Deployment order through schema 007

1. Confirm the database identity, restore point and actual current schema. Fresh databases start at 001. Apply only missing migrations in numeric order. An installation on 002 needs 003 through 007. Check available disk, lock timeout and a maintenance window for index builds and the 007 settlement summary backfill. Allow an exclusive write window on the resolution table. Record executed migration digests and completion times in the environment log. The pilot has no automatic production migration runner.
2. Pause producers. Drain pilot work before the first activation using the [catalog runbook](../runbooks/catalog.md). Stop the old worker and API fleet. Maintain infrastructure-level send denial. Pre-M2 processes do not honor the controls. Do not rely on a mixed-version rollout. Before 006 reconcile old spend and all dispatching, unknown, submitted and delayed rows. Stop if any outcome or prior usage is outstanding. Establish approved starting balances before resuming. A missing policy is never an approval.
3. Run the additive [controls](../../db/002.sql), [trace and route context](../../db/003.sql), [evidence index](../../db/004.sql), [catalog](../../db/005.sql) and [accounting](../../db/006.sql) as the migration owner.
4. **Existing scopes after 006.** Before starting the new binary, reconcile the complete pre-upgrade scope inventory against the approved registry, including disabled applications. As the migration owner, begin one transaction. For each existing scope bind its exact scope as `$1` and its approved `sharedSafety` boolean as `$2` (false if omitted in an approved profile). Execute these statements separately with forced row security active.

   ```sql
   SELECT set_config('hodemail.scope', $1, true);
   UPDATE public.hm_stream SET safety = $2 WHERE scope = $1 RETURNING scope, safety;
   ```

   Require exactly one matching row and value per scope. Roll back on missing approvals, unexpected scopes or mismatches. Commit only after checking the entire inventory. This one-time step does not enable a disabled application or populate safety tags on old messages. Drain legacy work before switching to shared restrictions. Skip this step on an empty installation. The API pins new scopes at creation. Do not grant runtime roles an update for this step or overwrite an established pin on restart.
5. Apply [role and key state](../../db/007.sql) as owner, then either [development grants](../pilot.md) or [private roles](../runbooks/private.md) and [operator grants](../runbooks/access.md). Check forced policies, DB roles, schema and active registry. The runtime startup rejects missing tables, inactive RLS and control write grants. Keep control and platform credentials off all runtime hosts. Under 007, publish keys and catalog from the API first, then start matching intake and worker processes with transport blocked. Verify the epoch, primary clock, credential separation and recovery readers before any route lease.
6. Confirm `hm_unresolved`, `hm_route_receipt` and `hm_evidence_message` are valid. Existing jobs keep null context and the legacy binding. The new binary reads both forms. Never run the old cleanup on these rows. Start the API without worker send permission. Check startup, the active scopes and operator status. Pause the canary service, verify exact retry and new refusal, deny a disposable credential, check the alternate key and sibling app. Start the worker in a contained test setting and verify the pause.
7. Resume only after independent review, then observe one synthetic message, the matching event, cancellation, backlog and logs. Release real traffic only at the appropriate M4 gate.

**Rollback.** Freeze new admissions and transport first. After catalog activation roll forward to a higher generation using known-good content. Retain migrations 002 through 007, history, active denial state, outstanding attempts and evidence. Deploy a compatible patched build. If only an older binary is available keep it isolated from credentials and live traffic. Never undo a denial or restore a database backup just to roll back code.

## M2-09 · Signed local build rehearsal

The [workflow](../../.github/workflows/verify.yml) requests read-only repository access for pull requests and pushes to `development` or `main`. It installs tools, runs the checks and compares the change with the pull request base or previous push revision. A new branch push uses the parent of HEAD. It exercises [catalog packaging](../runbooks/catalog.md), [isolated recovery](../runbooks/recovery.md) and a clean synthetic build. There is no publication, provider invocation or deployment job. Prove runner isolation, branch protection, required reviews and check enforcement separately before relying on hosted results.

1. Use a clean checkout with the frozen installation above. `pnpm release:check` runs [the rehearsal](../../scripts/release.mjs). The script compiles to a new private directory and creates a canonical JSON package with runtime JavaScript, migrations, role grants, application metadata, OpenAPI, all linked submission fixtures, catalog examples and reference, pnpm settings and lockfile. It inventories package IDs and SHA-512 integrity values from both pnpm lock documents, including development dependencies and platform variants. It checks direct specifiers and resolutions against the manifest. The inventory describes locked inputs. Installed files, Python dependencies, container provenance and vulnerability review need separate evidence.
2. The script records the commit, clean state, Node version, creation time, artifact SHA-256 and two public key fingerprints. Separate ephemeral Ed25519 keys attest to the same statement under builder and reviewer roles. This simulates the protocol in one process. No human review, production key, signing service or authorization is involved. Local edits yield `clean=false` and are ineligible for separate verification. The hosted rehearsal also rejects a dirty checkout.
3. Keep the command's `dir`, `artifact`, `builder` and `reviewer` values separately from the files. Within one hour, from the same clean revision, run `node scripts/release.mjs verify "$dir" "$artifact" "$builder" "$reviewer"`. Verify the same bytes at every handoff. Never derive the expected digest or trust anchors from an incoming proof. The verifier accepts only the local exercise policy. A successful run grants no permission to publish or send.
4. The rehearsal reads back the package and checks the inventory and both signatures. It tests rejection of changed bytes, missing or substituted review, altered signed metadata, repeated trust anchors, revision drift, expired or future statements and an attempted production decision. On failure, hold the package and investigate the mismatched revision, inventory, digest, clock or review record. Preserve the prior verified package for a compatible forward repair. Do not regenerate approvals to clear an error.

The two files in `.local/release-…` are owner-read-only for the exercise. A filesystem owner can still replace them. A real release needs independently controlled signing keys, reviewer identity and separation, signed test and rollback evidence, protected artifact storage and provenance, revocation handling and explicit environment approval. [Decision 0007](../decisions/0007-qualification.md) records these boundaries.

## Evidence required per environment

| Level | Minimum proof |
| --- | --- |
| Local | Synthetic fixtures, real SQL and HTTP, negative cases, repeatable commands, changed docs and identified gaps. |
| Staging | Separate account, region, IAM, sender, resource quotas, telemetry, redrive, load, restore and intentional interruption with named approval. |
| Production | Reviewed artifact, migration evidence, release window, canary cap, named operator, rollback trigger and signed decision per product. |
| Expansion | Compare expected and observed recipients, unknowns, delivery lag, safety holds and provider invoice. Verify support coverage before adding critical traffic or an external organization. |

Incident response and rollback belong to [recovery](../runbooks/recovery.md). Future delivery automation should retain the test report and immutable artifact reference for each decision. No release step should require dumping customer payloads.
