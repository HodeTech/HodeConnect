# Change record template

Create a dated, task-specific Markdown file beside the owning phase README. Use its task ID in the heading and in the commit. Do not claim approval on behalf of a reviewer.

Link the file in the task's evidence cell. Keep earlier records there and separate complete links with ` · `. The [roadmap check](../../checks/roadmap.py) validates every record.

## Scope and outcome

Record the task, date, implementation revision or unambiguous commit reference, release status, owner role, affected scenarios and users. Describe prior behavior, reason for change, decision and alternatives.

## Implementation and interfaces

Link changed modules, request and response examples, schema versions and state transitions. Describe concurrency, retries, cancellation, error recovery, compatibility, feature activation, dependencies and integration guidance. Explain unchanged behavior important to callers.

## Security, data and cost

Identify principals, grants, trust boundaries, sensitive fields, log exposure, retention, provider effects, residual risks and reviewer. Include the performance question, measured baseline, environment, sample size and result where relevant. Mark unmeasured claims.

## Verification

Provide commands, environment, fixture IDs, expected and observed outcomes, negative cases, interruption or recovery test and unresolved evidence. Separate local, provider and production observations. Reference the acceptance rows and updated integration guide. Explain any inapplicable section.

## Release and follow-up

Specify deployment order, migrations, rollback trigger, safe recovery steps, alerts, owner and follow-up task IDs. Link the release notes and original phase. Later corrections should append a dated clarification or link the superseding record.
