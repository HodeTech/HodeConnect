# Integration guide template

Create a sibling document named for the service, use case or provider. Remove these instructions in the completed guide.

1. **Ownership and state.** Give the phase and task ID, product owner role, environment, supported versions, data class, current evidence level and missing decisions.
2. **Provisioning.** Describe exact scope, origins, profile, verified sender, rights, secret distribution, allowlists and rotation. Include the least-privilege consumer separately.
3. **Wire mapping.** Map business trigger to template key, immutable version, variable types, locale, reference, time zone, maximum deadline and recipient restrictions. Link to a sanitized fixture and executable example. Document success, partial results and error envelopes.
4. **State and failure.** Document transaction ownership, stable key creation, timeout and retry policy, pause, cancellation, unknown handoff, recipient restrictions, cursor retention and replay. Specify who owns each side effect.
5. **Acceptance and rollout.** Give setup commands, synthetic verification, negative and isolation checks, capacity, operator metrics, known limits and expected output. Identify canary, independent rollback, compatibility window and release owner.
6. **Traceability.** Link implementation record, responsible phase, acceptance cases, contract, tests, operational procedure and subsequent change history. Update the [index](README.md).
