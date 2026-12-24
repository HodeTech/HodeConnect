# M2-10 · Versioned documentation and integration examples

**22 December 2026 · local evidence · T03 and T09.** Earlier planning combined release milestones, decision history and acceptance tests on one page. The [current tracker](../../README.md) now links each stable milestone to scoped tasks, owners, acceptance scenarios, exit evidence and rollback. The [original URL](../../../roadmap.md) retains decision IDs. Existing product instructions and wire contracts remain reachable.

## Changes and ownership

- [Contribution rules](../../../../CONTRIBUTING.md) require a task, phase record, test evidence, updated consumer guidance and change history in the same revision. [Template](../../../engineering/change-template.md) covers security, data, cost and rollback. The [engineering handbook](../../../engineering/README.md) separates pilot behavior from production objectives and provides runbooks.
- [Integration index](../../../integrations/README.md) maps each initial producer to least-privilege grants, a fixture, a repeatable example and recovery steps. [Example client](../../../../scripts/example.mjs) accepts only three known fixture names, validates development and the template, prevents redirects, sets a timeout, regenerates synthetic UTC dates, replays the same key and waits for the expected feed event. Output omits request bodies, recipient addresses, key material and cursors.
- [Tracker validation](../../../../checks/roadmap.py) checks dependency order, unique task IDs, linked phase evidence and coverage of the acceptance register. Its optional comparison checks for corresponding documentation and release notes. [Contract validation](../../../../checks/contract.py) checks nested Markdown links and contract versions as well as fixtures and guidance. No new service dependency or hosted automation is required.

## Evidence and limitations

Follow [verification](../../../engineering/delivery.md) and the [demo](../../../../README.md). Three invocations against one clean sink instance observed sign-in delivered, renewal scheduled then cancelled and incident delivered. The checks exercise a single synthetic service with several profiles. The integration suite separately exercises restricted keys, scopes and revocation. A local example establishes neither an actual product connection nor a live provider result. The 0.2.0 suite passed 18 integration tests under Node 22.23.1 and PostgreSQL 16.15. Document checks ran under Python 3.12.13. The tracker covered 11 phases, 48 tasks, 21 acceptance scenarios and four detailed records, with one retrospective grouping the four M1 tasks.

A disposable copy was also tested with an incorrect implementation reference, a task whose record named another ID, an unowned acceptance case and a missing link in a nested phase file. Each failed the corresponding check.

The comparison command detects changed paths, not the accuracy of text. Reviewers still check that the chosen record explains the change. Hosted branch protection, independent review and production documentation sign-off remain M2-09. No DB migration is needed for these checks. On tooling failure preserve each linked record, repair the check or run the underlying commands directly and record the discrepancy.

## M2-10 · 22 December 2026

The [workflow](../../../../.github/workflows/verify.yml) compares a fresh history with the empty tree and keeps the [shared merge base](../../../engineering/delivery.md) for new branches with a distinct common ancestor. The [checker](../../../../checks/roadmap.py) resolves a tree from that base or the usual push and PR commits. On Darwin arm64 with Python 3.12, disposable one- and two-commit histories caught missing evidence for root-only code. Comparing with the root commit saw only later changes. Removing either M1 or M2-07 from the M2b exit row failed validation. If comparison fails, hold the merge and check the base and evidence manually. Hosted branch protection remains separate.

**PR #1 closeout.** M2-10 reconciled the [phase tracker](../../README.md) with all 71 task rows on 22 December 2026. M1, M2 and M2b each have only locally verified tasks. M0 and M2c still have active work. [Merge evidence](../../acceptance.md#pr-1-merge) records the verification scope. Recheck counts and dependencies with [the tracker](../../../../checks/roadmap.py) if any status changes. Revert the status edits if the evidence is withdrawn. No service or contract change.

**PR #2 closeout · 23 December 2026 · M2-10 · T03, T09.** Reconciled all 75 task rows across 13 phases against [merge evidence](../../acceptance.md#pr-2-merge). The two additional local tasks since PR #1 are M1-05 and M2c-09. At that merge M4b-04 and M6-08 were planned. The [tracker](../../README.md) then recorded 36 local, six active, five blocked and 28 planned tasks. Its next product decision is M0-01. [Offline SES completion](../03-ses/qualification.md#pr-2-merge) leaves the five provider gates blocked. No task gained production approval. If evidence changes, correct the linked record and rerun [the documentation checks](../../../engineering/delivery.md). No contract, service or deployment change.

[Phase](README.md)

**24 December 2026 · M2-10 · T03, T09 · [PR #3 merged](../../acceptance.md#pr-3-merge).** Checked the 75 tasks in 13 phases against the [tracker](../../README.md). Nine planned tasks now have completed local implementations and await field acceptance. The five provider tasks still await qualification. Totals are 36 local, six active, 14 blocked and 19 planned. [M0-01](../00-scope/README.md#decision-form) remains the first product decision. This closeout changes no runtime, schema or API. Correct the linked evidence and rerun [documentation checks](../../../engineering/delivery.md) if a status changes.
