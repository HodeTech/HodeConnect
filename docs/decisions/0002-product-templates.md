# 0002 · Product mail and versioned brand profiles

**22 December 2026 · M0-01.** HodeTech selected HodeConnect for product email integrations across its projects. The catalog design below is proposed for [M6-05](../roadmap/phases/06-service-mail/README.md). Approval of a brand, content, processing environment or live route remains separate.

## Current boundary

The pilot maps each sender to a single key and version. The [request schema](../../contracts/openapi.yaml) checks the permitted combinations. The worker verifies the binding before rendering. Replacing a global mapping could change discovery or strand work already accepted. See the [delivery architecture](../architecture.md) for ownership and the [current workflow](../engineering/workflows.md) for dispatch.

## Catalog requirements for product email

- A project owner approves display name, localized legal and support copy, verified domains, sender and reply profiles, destination map, colors and optional reviewed static logo. Platform verifies domain ownership and binds an immutable revision to authorized applications per environment. A product customer or workspace cannot choose a brand. Never fetch a caller URL or expose sender credentials.
- A content owner and reviewer approve each purpose, data classification, variable schema, locale, sender, deadline, schedule, tracking and reply policy. Preview accessible HTML and equivalent plain text with images disabled. Missing translations stop activation. Keep logins, service mail, campaigns and support separate even when visual assets are shared.
- Discovery, admission and dispatch must agree on the exact scope, sender, key, revision and locale. One sender may have several explicit grants. Granting one version never grants another. Check write rights independently. Enforce capacity and expiry by message class so device notifications cannot inherit scarce login capacity by sharing the accounts sender.
- Bind the reviewed source, schema, renderer, brand, destination and route versions to each intent. Keep prior artifacts through the last job and replay window. Recheck current permission, holds and deadline at handoff. Revocation stops dispatch. A profile edit cannot rewrite a queued message. Preserve receipt lookup, exact replay and event history.
- The existing discovery schema enumerates supported template keys. Test old strict readers before exposing a new key, even on a familiar sender. Restrict expanded discovery to compatible applications or introduce a parallel API version if needed. Keep existing scoped readers usable throughout migration.

## Alternatives and operation

Per-project provider adapters duplicate credentials and retry authority. Caller-provided content moves sender and link review outside the service. In-place template edits make old work irreproducible. A scoped catalog costs additional review, version storage and migration tests, while allowing the same service to support distinct products without sharing recipient lists.

Until implementation, keep the [offline examples](../integrations/relavium.md) outside HTTP discovery and dispatch. Before publishing a revision, qualify scoping, producer rendering and consumer compatibility together. Pause on a mismatch. Restore only an authorized compatible revision for new intents and reconcile admitted work under its original binding. No direct product fallback to SMTP, vendor SDKs, mailbox polling or vendor callbacks. Preserve independent non-email escalation. Mandatory communications controlled by an external issuer stay with that issuer. Reconcile duplicate ownership before onboarding.

Revisit with platform, security and product owners if customer-controlled brands, asset hosting, external tenants, new link destinations or incompatible discovery clients change the trust boundary. [T29–T31](../roadmap/acceptance.md) describe the open tests.

**22 December 2026 update.** [Decision 0005](0005-catalog.md) moves the catalog from M6-05 to M2c before the first rollout. The product-specific extensions retain their separate qualification steps.
