# Integration and operator experience

**Planned console.** [M4c user journeys](../roadmap/phases/04c-platform/experience.md) cover staff access, environment changes, error recovery, accessibility testing and measurable task outcomes.

## Design rules

- Expose one stable application contract across transports. A product starts with an expiring credential, base URL, sender profile, approved template and the [working example](../../scripts/example.mjs). The operator maintains real sender and provider configuration separately.
- Keep secrets off devices. A server stores its own business operation, one random intent key and exact body. A request identifier connects redacted errors to support. Show a generic confirmation on public identity flows regardless of account existence.
- Preserve a complete plain-text alternative and verify both locales with realistic long names, accents, narrow displays, reading order, accessible link text and disabled images. Verify the sender, reply mailbox and expiry copy with a product owner before activation. Never expose a challenge in a subject, link preview or screenshot.
- New clients must reject unexpected origin redirects, enforce a connection and request timeout within the business deadline, parse typed errors and cap retries with jitter. Unknown future delivery states require another read or human review, never an automatic repeat send.
- [M4b-04](../roadmap/phases/04b-console/README.md) covers scoped template editing, preview, explicit publication, conflict recovery and accessibility. Use the [library API](../integrations/template-library.md) through the staff backend. Keep editing credentials off the browser.
- Maintain the `/v1` contract for existing consumers. Treat new required fields, narrower accepted values, changed meanings or removed states as breaking. A new template revision preserves approved old jobs. Incompatible API behavior needs a parallel version, client inventory, migration instructions, telemetry and a dated retirement decision. The package version is independent of the URL.

## Acceptance exercises

| User | Task | Evidence to collect |
| --- | --- | --- |
| New backend developer | Start from a clean checkout, discover scope, submit a synthetic message, repeat the key and recover the delivery event. | Target under 15 minutes after prerequisites. Record elapsed time, failed steps, unclear errors and missing instructions. No vendor console access. |
| Product maintainer | Add a second service, receive a foreign 404, rotate its key, replay an existing intent and recover from a 410 cursor. | Scoped fixture and test, no cross-service visibility or duplicate business side effect. |
| On-call operator | Find the exact app and environment, pause it, verify another continues, deny one key and recover held work safely. | Sanitized ticket, actor, revision, elapsed time and independent observation of active state. |
| Support or finance | Later, explain an unknown delivery or inconsistent invoice without opening message content. | Scopes enforced, distinct unknown and zero counts, keyboard-only flow, explicit timezone, freshness and empty states. |

Run [the disposable panel](../runbooks/staff.md) for the automated baseline. `pnpm test:staff` checks roles, keyboard entry, draft conflicts, narrow layouts, denied writes and continued API access. The exercises above still require independent human users. Feed each finding into the owning phase. Before adopting an SDK, prove two independently implemented server clients using the same fixtures and error semantics. Keep the REST quick start available without the SDK.

[Consumer protocol](../integrations/events.md) · [Operator metrics](../operations.md) · [Release checks](delivery.md)
