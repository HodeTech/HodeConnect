# Sending from an application

**Choosing a version.** Use the [v2 integration guide](integrations/v2.md) and [v2 OpenAPI](../contracts/v2.openapi.json) for application-provided bodies, scoped templates, scheduling and per-recipient receipts. The following pilot uses v1. Select the version provisioned for the credential and keep it stable for the lifetime of each intent.

See the [product integration guide](integrations/email.md) for a working Node.js backend client, the mTLS discovery check, receiver recovery and a local portal walkthrough.

`POST /v1/messages` accepts an optional `channel` of `email`. It is the sole supported channel in 0.7.0. An omitted channel and explicit email describe the same intent, so retries across an upgrade retain the existing IDs. Unknown channels, including `sms`, fail with 422 before admission. Applications cannot select the provider. See the [upgrade guide](engineering/delivery.md#hodeconnect-07).

In 0.7.0 the [optional server catalog](integrations/catalog.md) filters discovery by active sender, template and locale. An empty `GET /v1/templates` list means no new sends are available. Existing requests and single-recipient responses remain valid. The sixth operation lists the template contracts. No client selects branding or a provider.

**Local v1 pilot** · [OpenAPI 3.1](../contracts/openapi.yaml) defines the wire format. The [local service](pilot.md) listens on loopback. Remote hosts in examples are placeholders. Use a clock fixed at 2027-02-01 10:00 UTC for the examples. Generate fresh absolute deadlines for future tests.

The [private listener](runbooks/private.md) requires TLS 1.3, a trusted client certificate valid for at most 24 hours and a bearer token for the same application. Missing or untrusted client certificates fail during the handshake. Invalid tokens or certificates exceeding the lifetime policy return 401. A mismatched workload returns 403. OpenAPI's global bearer requirement covers both servers. The private server adds `WorkloadCertificate` through the `x-required-security` extension. Configure mTLS explicitly if your generator ignores extensions.

## Connect a project

Start with GET /v1/capabilities to check the calling organization, project, application, environment, scopes, expiry, limits and templates. See [worked requests and responses](integration.md). The pilot uses a trusted file and restart for administration. The following onboarding and control requirements describe the production workflow.

1. A HodeTech administrator creates an organization, a project and a separate environment for each of development, staging and production. Record a technical owner, escalation contact, allowed countries, data classes, rate and cost ceilings. An organization owns its projects. An application is a caller inside one project. One project can contain a web API and a worker with different rights.
2. Verify a sending subdomain with the selected provider in each route. Bind branded sender profiles, response mailboxes and approved link origins to the application. Do not let a caller send as a sibling brand.
3. Approve localized templates and their input schemas, permitted senders, category, expiry, retention, tracking and rate policies. Bind their immutable revisions to the caller. Test a synthetic preview in every locale.
4. Issue a scoped, expiring server credential. Grant only the necessary subset of `messages.write`, `messages.read`, `messages.cancel` and `events.read`. Keep it in a secret manager. A client application, browser or CLI distributed to end users calls its own product backend. It never receives a HodeConnect credential.
5. Use the development sink locally. Staging has its own recipient allowlist and no production access. For production follow the [release checks](roadmap.md). Expose an explicit last-used time, rotation deadline and revoke action for every credential.

## Confirm the application and template

Set `X-HodeConnect-Expected-Scope` to the independently configured `organization/project/application/environment` on any operation. It is required in production, for every signed binding in any environment and for template library operations. It is optional on other unbound non-production calls and cannot select a tenant. The [isolated alert candidate](runbooks/rollout.md) also requires a structured sender. A mismatch returns 403. New clients should send the full `sender` object as shown in the [scoped example](../contracts/examples/alert-copies.json). Its four identity fields must match the authenticated caller, including on replay. `profile` selects a registered sender. Legacy strings such as `"alerts"` use the credential's scope.

`GET /v1/templates` requires `messages.write` and no body, idempotency key or query. Match `owner`, `sender`, `key`, `version` and `locale` before preparing a request. Each active language has a separate entry. Validate `template.variables` against its standalone JSON Schema. `placeholders` describes the text renderer, which can derive fields such as `billingUrl`. Never send the grant `revision`, placeholders or owner as template inputs. Catalog entries include `content: {id, version}`. Match its id too when multiple entries share a contract. Pass it unchanged as `template.content` with a full scoped sender to require that publication. Missing, disabled, foreign or replaced selections fail with 403 on new intents. Omitting the selector chooses only the active default, as listed in capabilities. Strict discovery readers must accept the additional property and multiple entries per language. [Template administration](integrations/template-library.md) requires a separate credential and a mandatory scope header. An empty list means no active choices. Old `GET /v1/capabilities` readers retain their original shape. Neither response guarantees delivery.

## Submit one intent

```http
POST /v1/messages HTTP/1.1
Host: api.hodeconnect.example
Authorization: Bearer <server-credential>
Idempotency-Key: renewal_01ABC_20270205
Content-Type: application/json

{
  "sender": "billing",
  "replyTo": "support",
  "to": {"address": "customer@example.net", "name": "Example Customer"},
  "template": {
    "key": "renewal-reminder",
    "version": 2,
    "locale": "en-US",
    "variables": {"plan": "Standard", "renewalDate": "2027-02-05", "accountPage": "billing"}
  },
  "reference": "renewal_01ABC",
  "sendAt": "2027-02-02T09:00:00Z",
  "expiresAt": "2027-02-02T10:00:00Z",
  "labels": {"feature": "subscription"}
}
```

```http
HTTP/1.1 202 Accepted
Location: /v1/messages/msg_0123456789abcdef
Content-Type: application/json

{
  "id": "msg_0123456789abcdef",
  "state": "scheduled",
  "revision": 1,
  "acceptedAt": "2027-02-01T10:00:00Z",
  "updatedAt": "2027-02-01T10:00:00Z",
  "expiresAt": "2027-02-02T10:00:00Z",
  "reference": "renewal_01ABC"
}
```

The response records durable responsibility. Only an authenticated delivery event establishes receiving-server acceptance. Inbox placement, reading and performing the requested action remain unproven.

| Input | Meaning and additional runtime checks |
| --- | --- |
| Authorization | Derive organization, project, app, environment, grants and sender allowlist from the credential. Never trust scope from a header, host alias or request body. |
| Idempotency-Key | Required for submission. Persist a random, opaque key alongside the business operation before the first network call. Never embed an address, code, account or invoice number. Key space spans all credentials of one application and environment. |
| channel | Optional `email`. Other values are rejected. |
| sender, replyTo | Scoped sender or legacy profile identifier and optional permitted reply profile. Resolve to verified, approved mailboxes. The default reply policy belongs to the template. No arbitrary envelope, custom headers, provider, priority, webhook or tracking flags. |
| to | One primary mailbox and optional authorized alert copies. Each address is a single mailbox. Parse with a maintained mailbox library. Start with ASCII dot-atom local parts up to 64 bytes and validated ASCII DNS labels with a letter at the start of the final label. Reject control characters, comments, lists and address literals. Lowercase the domain only. Never fold dots, plus tags or local-part case. |
| template | Pin key, immutable version, exact locale, renderer revision, variable schema and content digest. A missing translation fails closed. No caller-supplied subject, HTML or URLs. The catalog generates allowed HTTPS links from approved routes. |
| reference | Optional opaque business correlation for authorized readers. Never used for deduplication or as proof of identity. No customer data. |
| sendAt, expiresAt | UTC whole seconds. Absent sendAt means ready now. Maximum scheduling horizon 7 days. Deadline is exclusive, later than admission and scheduled time. For renewals allow at most 24 hours after the due time, alerts 15 minutes after admission, codes at most validMinutes after admission. Reject stale schedules. |
| labels | Closed, low-cardinality reporting dimensions. The catalog controls permitted values per template. In the pilot this optional value participates in the request fingerprint. Once the payload is cleared, only the sender profile remains for classification. There is no separate record of label presence or free-form analytics. Keep free text, user identifiers and addresses out. |

Strict JSON, UTF-8, 32 KiB maximum before parsing. Reject duplicates, unknown fields, malformed numbers and invalid dates. Ignore no optional field silently. Apply a 128 KiB rendered UTF-8 budget and the tighter provider-encoded limit. Use contextual escaping, a plain-text alternative and header-safe display names. Reject unsupported character sets before dispatch.

[Relavium draft fields](roadmap/relavium.md) are reviewed offline. They are absent from the v1 pilot. Keep version 2 of the v1 `renewal-reminder` template unchanged, including its refusal of an extra USD field.

### Alert copies

See [alert-copies.json](../contracts/examples/alert-copies.json). Each optional `to.cc` or `to.bcc` is a nonempty array of address objects with optional names. Each list is bounded by the active edition's `maxCopiesPerList` (0 or 4). Only explicitly enabled `monitor-change` editions support copies. The main address and CC remain visible to every recipient even if another delivery is suppressed or cancelled. Never put a blind recipient in visible fields. Reject repeats across all lists, including case-only variants. This conservative duplicate check does not change address matching for feedback or restrictions.

All deliveries and first events commit together. Each consumes quota. A group larger than the configured minute limit is invalid (422). Temporary quota exhaustion returns 429 for the whole intent. A disabled copy grant or unapproved route destination returns 403. Suppression is a per-recipient result. Keep the exact request, list order and key through retries. Changing even one destination conflicts. The 202 body and Location refer to the primary message. When copies exist, `copies.cc` and `copies.bcc` contain additional redacted projections in input order. Save every ID separately for GET, cancellation, events and restore. Cancelling one ID leaves the others eligible. Outcomes, provider attempts and budget settlements are independent. Never combine projections by reference.

### Three pilot templates

- [Sign-in code](../contracts/examples/sign-in.json) uses the accounts sender. The identity service generates and verifies a single-use challenge. It rate-limits requests, sets the real deadline and invalidates the previous challenge when issuing a replacement. Code lifetime starts at issuance. HodeConnect may shorten the delivery window but never extend validity. Keep codes out of subjects, telemetry, operator screens, event bodies and replay tools. Disable open and click tracking.
- [Renewal notice](../contracts/examples/renewal.json) uses the billing profile and optionally routes replies to support. The billing service owns the date, verifies eligibility and cancels outdated reminders before a plan change. Prefer scheduling in the product when revalidation at delivery is essential. Messages already handed off cannot be recalled. Suppress duplicate merchant notifications through an explicit responsibility matrix.
- [Monitor alert](../contracts/examples/incident.json) uses an alerts sender. The monitor owns deduplication, subscription state and incident ordering. No endpoint URLs, request details or customer payloads enter the template. A stale alert expires. Keep an independent emergency notification channel.

The initial examples deliberately enumerate three contracts. New keys require a reviewed schema branch, fixtures, template approval and publication. Existing clients keep their pinned version. Renderers must reject new required inputs on an existing version. Keep approved artifacts available through the last queued job. Revoking a template blocks pending dispatch.

## Runtime access and service pause

Every successful application request now requires the control store. A valid registry key can be denied by an [online revocation](runbooks/access.md). Treat a 401 as a reason to check expiration or rotation. Missing grants still return 403. Access checks also apply to exact replays. When paused, a valid key can still discover its configured grants, recover an exact replay, read events, check status or cancel eligible work. A new submission receives 503 with a 30-second Retry-After. Capabilities describe grants and limits, not the current health or pause state. A provider may still complete work claimed before a pause.

## Resubmission and status

- The caller saves the intent with its own business transaction in an outbox. Encrypt sensitive variables, expire locally and avoid plaintext queue copies. Reuse exactly the same key and JSON after timeout, 429 or 503. Use an established implementation of [JSON canonicalization](https://www.rfc-editor.org/rfc/rfc8785) for the request fingerprint and a managed keyed digest to protect low-entropy inputs. Object order is irrelevant. Do not recalculate default times for replay.
- After authentication, current authorization and body validation, resolve an existing key **before** expiry, quota debit or mutable catalog checks. A key with write access can recover the redacted response for a known matching intent even without general read access. Exact replay returns the same ID and latest redacted projection. Different content returns 409. Make the insert unique and atomic with admission. If the first response was lost after the deadline, retry exactly once for lookup with the original request. A genuinely new stale request fails. Keep the association 30 days. Clients must never treat its expiry as permission to send again.
- GET /v1/messages/{messageId} returns the latest redacted state. POST /v1/messages/{messageId}/cancel accepts neither a body nor an Idempotency-Key. Either returns 400. The operation atomically cancels scheduled, queued and retry_wait work. A matching cancellation returns 200 again. Once dispatch wins, return 409. Recheck product authorization when a recipient acts on a link regardless of email status.
- GET /v1/events?limit=50 returns an append-ordered page for the application environment. Each event contains an opaque ID, kind, recorded time and the projection at that revision. Save the page and cursor together. Within one feed generation, deduplicate by eventId and update the message projection only on increasing revisions. Poll with after=nextCursor, including after empty pages. Scope cursors to the same app and environment across key rotation. Invalid or foreign cursor returns 400. Retain the feed 7 days. After 410 (including a position ahead of a restored database), use a separate same-scope `messages.read` credential to reconcile tracked message IDs, then use `events.read` to restart from the oldest retained page. Overlap the two reads to close the race. Later outbound webhooks use the same events and polling recovery.
- After a [restore](runbooks/recovery.md), do not wait for 410. A reused position can still be valid. If the original sequence cannot be recovered, keep dispatch and subscriber actions frozen. Coordinate a new feed generation outside the API, which has no generation field. For each subscriber and scope, retire the old cursor and revision fence. Read every tracked ID with `messages.read` and replace its baseline with the authoritative restored state even if its revision decreased. Replay from the oldest retained page, advancing the projection only above the new baseline. Preserve completed side-effect records, isolate missing or disputed messages and explicitly reconcile every subscriber before reopening.
- For both 410 and restore recovery, [reconcile pending effects](integrations/events.md) on status reads and overlapping events regardless of revision. Queue only missing, permitted work using a key stable across generations. Keep execution frozen during restore.
- Public sign-in and reset pages return the same response regardless of account existence or suppression. Only scoped servers can read redacted status. Never expose a recipient search endpoint to applications.

| HTTP | Code | Client handling |
| --- | --- | --- |
| 400 / 413 / 415 | bad_request / oversized / unsupported_media | Repair encoding, syntax, size or content type. |
| 401 / 403 | unauthenticated / forbidden | Check credentials and grants. Production and signed bindings require `X-HodeConnect-Expected-Scope`. Missing, wrong or legacy-only scope returns 403. Both spellings together return 400. Do not try another project. |
| 404 / 410 | missing / cursor_expired | Hide foreign records. Reconcile an expired feed. |
| 409 | conflict / too_late | Investigate a changed intent, lost cancellation race or an expired, consumed or mismatched probe. |
| 422 | invalid_message | Fix the input. A safe top-level field hint is optional and can be absent for ambiguous schema failures. |
| 429 | throttled | All operations can hit the per-process source and token limits. New submissions also have durable quotas. Wait at least the required Retry-After seconds, add jitter and respect the original deadline. |
| 503 or transport failure | unavailable or no response | Honor Retry-After when present. Bound retries with backoff and jitter. A timeout conveys no delivery evidence. |

Retry submissions with the exact body and intent key. Repeat reads with the same path and query, preserving the last committed event cursor. Cancel again using the same message ID without a body or key. A one-second overload hint is a minimum delay.

Application errors use a stable envelope such as `{"code":"invalid_message","requestId":"req_01ABC","field":"template"}`. Only the listed method and path pairs are supported. For example, an authenticated `HEAD /v1/capabilities` returns 404 without a body. TLS failures, HTTP parser errors or timeouts can omit JSON and the request ID. Never log raw error bodies or pass through provider responses. Unexpected 5xx responses follow the same uncertain-outcome rule.

## Planned extensions

Each requires a separate versioned proposal and tests. A batch endpoint expands to independent intents with per-item keys, validation and partial results. A campaign endpoint requires consent evidence, audience snapshots, scheduled waves, opt-out links and a rate ceiling. An inbound API accepts verified provider events and resolves conversation aliases. An SMTP submission gateway, if justified for legacy applications, maps per-app credentials to a restricted template profile. None may bypass the admission ledger.

The [v2 asset upload](integrations/v2.md) already returns a scoped identifier at quarantine time in combined development mode. Only independently approved, unexpired assets can be attached. Production attachments remain disabled.

## v1 connection check without sending

After the operator starts the check, use the product backend, mTLS, its bearer credential and the independent scope assertion. Send `X-HodeConnect-Probe: pending` on `GET /v1/capabilities` only. Record the returned check UUID. Echo it in the same header on `GET /v1/templates` for a writer or `GET /v1/capabilities` for a reader. No message is created. A `409` means no matching usable check or a stale or consumed step. Inspect the [portal result](runbooks/staff.md) before opening a new check. Log only the receipt, sanitized status and request ID. Keep raw tokens and private keys out of logs.

M4d-13 · [Selecting a registered sender address](integrations/email.md#aynı-profilden-birden-çok-adres) extends the structured sender. If the template advertises `senderAddresses`, choose one exact entry in `sender.address`. Keep the address in every replay. Single-address profiles retain the existing request shape.
