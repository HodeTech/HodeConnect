# Working on HodeConnect

Start from [the active phase](docs/roadmap/README.md) and [engineering handbook](docs/engineering/README.md). Keep one task ID in each work item, implementation record and commit description. A change may advance several tasks when the deployment is inseparable.

## Local setup

Use Node 22.23.1, pnpm 12.18, Python 3.12, OpenSSL, a local Docker daemon and Chrome or Brave. Follow the [installation and local checks](docs/engineering/delivery.md) including `python3.12 -m venv .venv` and the hash-pinned Python dependencies. Activate the environment in each shell. Use `pnpm demo:portal` for synthetic delivery.

## Operations record

For server, network, DNS, firewall, VPN, identity, certificate, provider, deployment, monitoring or recovery work, start with `products/hodeconnect/operations.md` in the separate IT-Devops repository. This also applies to console changes, temporary access, revocation and rollback.

1. Read that repository's security rules and current environment inventory. Record scope, approval and rollback under `records/changes/` before a live change.
2. Keep executable configuration here. Update the operating procedure and planned dependencies there when the design changes. After an operation, read back the actual state, record the UTC result and outstanding checks, and update `products/hodeconnect/environments/<environment>/inventory.yaml` and its evidence reference. Preserve prior history.
3. Run `make index`, `make check`, `make status` and `git diff --check` in IT-Devops. Report both repositories' results. Keep private identifiers and operational evidence out of the public repository. A code merge alone cannot establish a live state.

## Required documentation for a change

| Change | Update together |
| --- | --- |
| Service, automation or tests | Owning phase task, [implementation record](docs/engineering/change-template.md), tests, affected acceptance evidence and [changelog](CHANGELOG.md) |
| REST, template, provider or example | All of the above plus contract or fixture, [integration guide](docs/integrations/README.md), client impact, error handling and compatibility |
| Data, access or privacy | Migration and grants, trust or lifecycle document, operator runbook, denied cases, rollback and security review status |
| Performance | Baseline, repeatable workload, measurements with units and caveats, regression test and next qualification step |
| Architecture or release boundaries | A decision with alternatives and consequences, current and target diagrams, dependencies, owners and reopening conditions |

Follow [the delivery procedure](docs/engineering/delivery.md). Use strict TypeScript, explicit scope, small reviewed dependencies, redacted fixtures and relative Markdown links. Keep provider SDK types behind the port. Avoid secrets, actual mailboxes, live queue bodies and private infrastructure identifiers in code, issues and evidence.

**Before merging.** Run `pnpm verify` and `pnpm docs:change --base <comparison-commit>` in the documented environment. Review the changed behavior against the human guide, including the negative and recovery paths. Confirm every local or accepted task points to its own evidence. Production requires independent approval by default. The hosted [signed solo exception](docs/engineering/delivery.md#release-authority) requires the same pinned owner to author and merge the PR and separately approve staging and production. It cannot supply a second human review. The [owner-signed management route](docs/engineering/delivery.md#manual-management-publication) requires a separate release signature and an empty product registry. A passing local command cannot grant production readiness.
