# Delivery, release and rollback

## Change lifecycle

1. Open the task in [the phase tracker](../roadmap/README.md). Identify affected contracts, users, data, ownership, acceptance scenarios, failure path and rollback before coding. Record major design choices under `docs/decisions/`. Link superseding decisions instead of silently editing the original reasoning.
2. Implement the smallest independently verifiable behavior. Update tests, versioned schema, integration guidance, migration path and a dated [change record](change-template.md) together. Maintain one location per fact. A short changelog entry points to the detailed record.
3. Run the local checks below. A second reviewer should inspect access, cryptographic library use, sensitive data flow, migration, recovery and supplier changes before production. Record the reviewed revision, actual environment, limitations and any disagreement. Preserve failed evidence and its resolution.
4. Before production, configure required repository checks, isolated runners and environment approvals. Build one immutable artifact from the reviewed revision with pinned dependencies, inventory, provenance and verification. Promote the same digest across environments. The current repository supplies local commands only. This page does not claim hosted enforcement or deployment.

## Reproducible checks

Prerequisites are Node 22.18+, pnpm 12.18, local Docker and Python 3.12 with a compatible virtual environment. Keep the virtual environment outside version control.

```sh
pnpm install --frozen-lockfile
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r checks/requirements.txt
pnpm verify
pnpm docs:change --base HEAD
pnpm bench:quota
pnpm bench:review
pnpm catalog:preview
pnpm observe:rules
pnpm observe:check
```

`pnpm verify` checks formatting, TypeScript, the structured phase tracker, OpenAPI examples, local observability isolation and signal references, relative links and the PostgreSQL integration suite. `pnpm docs:change --base HEAD` compares uncommitted work, including tracked, staged and new files, with HEAD. On a reviewed branch use the actual comparison commit. A change in implementation needs a corresponding record. Contract or client changes also need integration documentation. The checker tests presence and linkage. A reviewer evaluates factual accuracy. See [contribution rules](../../CONTRIBUTING.md). Benchmark results are advisory and should include hardware and database context.

## Deployment order through schema 006

1. Confirm the database identity, restore point and actual current schema. Fresh databases start at 001. Apply only missing migrations in numeric order. An installation on 002 needs 003 through 006. Check available disk, lock timeout and a maintenance window for both index builds. Record executed migration digests and completion times in the environment log. The pilot has no automatic production migration runner.
2. Pause producers. Drain pilot work before the first activation using the [catalog runbook](../runbooks/catalog.md). Stop the old worker and API fleet. Maintain infrastructure-level send denial. Pre-M2 processes do not honor the controls. Do not rely on a mixed-version rollout. Before 006 reconcile old spend and all dispatching, unknown, submitted and delayed rows. Stop if any outcome or prior usage is outstanding. Establish approved starting balances before resuming. A missing policy is never an approval.
3. Run the additive [controls](../../db/002.sql), [trace and route context](../../db/003.sql), [evidence index](../../db/004.sql), [catalog](../../db/005.sql) and [accounting](../../db/006.sql) as trusted owner with full row visibility, then the [runtime grants](../pilot.md) and [operator grants](../runbooks/access.md). Check forced policies, DB roles, schema and active registry. The runtime startup rejects missing tables, inactive RLS and control write grants. Keep control credentials off API and worker hosts.
4. Confirm `hm_unresolved`, `hm_route_receipt` and `hm_evidence_message` are valid. Existing jobs keep null context and the legacy binding. The new binary reads both forms. Never run the old cleanup on these rows. Start the API without worker send permission. Check startup, the active scopes and operator status. Pause the canary service, verify exact retry and new refusal, deny a disposable credential, check the alternate key and sibling app. Start the worker in a contained test setting and verify the pause.
5. Resume only after independent review, then observe one synthetic message, the matching event, cancellation, backlog and logs. Release real traffic only at the appropriate M4 gate.

**Rollback.** Freeze new admissions and transport first. After catalog activation roll forward to a higher generation using known-good content. Retain migrations 002 through 006, history, active denial state, outstanding attempts and evidence. Deploy a compatible patched build. If only an older binary is available keep it isolated from credentials and live traffic. Never undo a denial or restore a database backup just to roll back code.

## Evidence required per environment

| Level | Minimum proof |
| --- | --- |
| Local | Synthetic fixtures, real SQL and HTTP, negative cases, repeatable commands, changed docs and identified gaps. |
| Staging | Separate account, region, IAM, sender, resource quotas, telemetry, redrive, load, restore and intentional interruption with named approval. |
| Production | Reviewed artifact, migration evidence, release window, canary cap, named operator, rollback trigger and signed decision per product. |
| Expansion | Compare expected and observed recipients, unknowns, delivery lag, safety holds and provider invoice. Verify support coverage before adding critical traffic or an external organization. |

Incident response and rollback belong to [recovery](../runbooks/recovery.md). Future delivery automation should retain the test report and immutable artifact reference for each decision. No release step should require dumping customer payloads.
