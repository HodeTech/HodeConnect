# M8 · Inbound and support workflows

**Entry.** M4 plus a documented need for inbound processing, named support owner and permission to handle message contents.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M8-01 | planned | Support selects mailbox, CRM or helpdesk ownership for S13–S15. Test MX coexistence, scoped aliases, closed threads and forwarding. Verify approved outbound replies and inbound events for one [Portal-owned ticket](../../../integrations/relavium.md) without exposing internal notes. | T09, T21 | [Ownership](../../../scenarios.md) |
| M8-02 | planned | Backend authenticates inbound provider evidence, isolates untrusted MIME and attachments, enforces limits and loop detection, then records one idempotent thread event. | T10, T12, T21 | [Input boundaries](../../../engineering/security.md) |
| M8-03 | planned | Assess S20 legacy SMTP separately. Require authenticated internal relay, template mapping, recipient limits, audit and abuse stop before enabling any legacy client. | T03, T21 | [Legacy gate](../../../application-api.md) |

**Exit.** Show duplicate inbound IDs cannot create duplicate work, spoofed identity cannot authorize account actions and the mailbox survives a failed handoff.

**Stop and recovery.** Disable import and auto-replies. Preserve evidence under retention rules and return ownership to the existing helpdesk.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
