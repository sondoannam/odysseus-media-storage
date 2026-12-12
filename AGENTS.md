# Agent Instructions

<!-- HARNESS:BEGIN -->
## Harness

Start with the requested outcome and use the repository as the system of record.
Find the relevant code, interfaces, commands, tests, and evidence through the
repository map in `docs/README.md`. `docs/WORKFLOW.md` describes repository
understanding, missing capabilities, authority, and trust.

- Respect the requested scope. Inspection does not authorize edits or operation.
- Prefer source references over duplicate summaries. Preserve product intent
  and rationale that code and tests do not express.
- Identify missing capabilities needed to act, observe, or verify. Report what
  is unavailable or unproven instead of inventing commands or claiming success.
- Before changing externally observable policy, establish repository authority.
  Stop at material unresolved choices; configurable defaults are not authority.
- Preserve user-owned state and use the repository's native safety and validation
  checks. Explain observed results and their limits.
- Only invoke a Harness skill when the user explicitly requests it.

Consumer repositories own their task workflow and planning. Harness provides
context and optional tools, without a task database or orchestration lifecycle.
<!-- HARNESS:END -->

## Studio operating guide

1. Read the brief and define a slot by function, medium, hard constraints and
   tags. Start with README and docs/warehouse.md. If rights or availability
   are missing, say which slot is blocked. Do not widen scope silently.
2. Shortlist approved assets; inspect the actual previews and compare the
   top two when possible. State why the choice serves this brief, not just
   which tags matched. Check media against the real viewport and mix.
3. Lock explicit versions and materialize into a fresh output directory. If
   a file is missing, forbidden or corrupted, stop and report the exact ref.
   Do not substitute a newer version in an existing lock.
4. Upload useful new work only to the authorized warehouse. Register in
   review with provenance and checksums, then leave the rights decision to an
   authorized reviewer. Discoverability by default is not publish permission.
5. Never enable link sharing, include credentials, or publish a video as an
   implicit part of any catalog operation.
