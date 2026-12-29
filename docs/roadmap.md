# Noesis MVP roadmap

The local MVP is complete through Phase 7. See the [setup and verification commands](../README.md) and [architecture](architecture.md).

## MVP architecture

Use the existing root for an npm workspace containing `client/` and `server/`. The React client uses React Router for navigation and TanStack Query for server state. A single Express REST API owns business logic and MongoDB access. Keep feature modules in the same server process.

A typical request passes through an Express route, authentication and Zod validation, a controller that handles HTTP details, and a service that applies access rules and calls Mongoose models. Use shared error middleware for safe, consistent responses.

Start with one owner per project. A project owns its ingestion keys, issues and error events. Each event records one occurrence. An issue groups occurrences with the same project and fingerprint. Use server receipt time for dashboard windows. Keep ingestion synchronous for the MVP.

## Completion criteria

For each implementation phase, add tests for the behavior introduced, run relevant Vitest and Supertest suites, lint, strict type checks and builds, and report the results. Use an isolated test database for persistence tests. Document how to reproduce the checks. Flag unmet criteria before stopping.

### Phase 0 — Workspace inspection and planning (complete)

- Inspect visible files, Git status, Node.js and npm. Report any unavailable information.
- Verify that the root instructions and this roadmap are the only new files. Leave application setup for Phase 1.

### Phase 1 — Foundation (complete)

Verified on 2026-12-29 with Node.js 24.13.1 and npm 11.8.0. Installation, strict type checks, lint and both production builds passed. All four Vitest tests passed, including Supertest coverage of disconnected health, JSON errors and unknown routes. The compiled API rejected an invalid PORT before listening.

During the live check, Mongoose connected to local MongoDB. Direct and Vite-proxied health requests returned HTTP 200 with database state `connected`. Headless Chrome displayed both service states. See [README](../README.md) to reproduce the checks. Git metadata remained unavailable.

Completed criteria

- Set up the two TypeScript workspaces and the stack in [AGENTS.md](../AGENTS.md). Document installation, local MongoDB setup, environment variables and root scripts. Exclude secrets from version control.
- Start the Vite client and Express server locally. Confirm the client can read API health and the server reports database readiness accurately.
- Verify invalid configuration fails clearly and HTTP errors have a consistent format. Run a smoke test and all project checks.

### Phase 2 — Authentication API (complete)

This phase covered backend authentication. Phase 6 added browser authentication and cache cleanup.

- Implemented registration, login, current-user lookup and logout. Added normalized unique emails, Argon2id hashes, signed HTTP-only cookies, origin checks, credentialed CORS and IP rate limits. See [authentication architecture](architecture.md).
- All 15 tests passed, including duplicate registration, invalid credentials, protected access, expiry, cookie clearing, origin restrictions and rate limiting. Authentication tests used a separate mongod process and temporary data directory.
- Strict type checks, ESLint and both production builds passed. Git metadata remains unavailable.

### Phase 3 — Project management and API key authentication (complete)

- Implemented six session-protected project routes. Active projects support creation, listing, retrieval, renaming and key rotation. DELETE archives the record and removes the key digest.
- Moved single-key issuance, digest storage and key authentication into this phase. See [project ownership and key lifecycle](architecture.md#project-ownership). The middleware is tested separately from management routes.
- All 21 tests passed using isolated MongoDB instances for persistence. Coverage includes ownership, invalid inputs, key generation and replacement, archive behavior and origin checks. Both workspaces passed strict type checks, lint and production builds.

### Phase 4 — Error ingestion and automatic grouping (complete)

- Combined ingestion and deterministic grouping in this authorized phase. The single-key project model remains in place. Additional key management is deferred.
- Implemented POST /api/ingest with project key authentication, IP throttling, a bounded JSON parser and strict Zod validation. Added separate Issue and Occurrence collections, a pure SHA-256 fingerprint and an atomic grouping update with a targeted duplicate-key retry.
- Verified all 33 tests, type checks, lint and both builds. A 24-request concurrent test produced one issue and 24 occurrences. The compiled API accepted the [cURL payload](architecture.md#error-ingestion) twice on an isolated loopback port with the same issue ID, distinct occurrence IDs and counts of one and two.
- Tests confirmed resolved issues reopen and ignored issues stay ignored. A simulated insertion failure confirmed that the issue update can persist without its occurrence. See [consistency limits](architecture.md#consistency-limits).

### Phase 5 — Issue management and dashboard APIs (complete)

- Implemented the five authenticated, owner-scoped [issue and dashboard endpoints](architecture.md#issue-management-and-dashboard-apis). Issue lists support literal message search, combined filters, deterministic sorting and typed pagination. Details and history use the same response sanitization. Status updates preserve the ingestion recurrence rules.
- Dashboard totals count persisted occurrences. The API returns issue totals by status and severity, five recent issues and seven UTC calendar days of activity including zero days. Project archival hides all child records, retains history and disables ingestion.
- Verification passed for 41 tests in six files, strict type checks, lint and both builds. Tests cover UTC boundaries, mismatched counters, empty projects, status transitions, redaction, pagination, authorization across owners and projects, and archive behavior. Persistence tests ran on isolated MongoDB processes. Git status remains unavailable.

### Phase 6 — Complete Noesis frontend (complete)

- Built sign-in and registration, Overview, Projects, Issues, issue detail, Test generator and Settings. Added light and dark workspace themes, compact mobile rows, keyboard-accessible actions, one-time key dialogs, integration snippets and loading, error and empty states.
- Moved the generator into this phase as requested. The owner-only endpoint validates fixed scenarios, labels test data and runs the ingestion service. See [frontend and test generation](architecture.md#frontend-and-test-generation).
- All 43 Vitest and Supertest tests passed across six files. Strict type checks, ESLint and production builds passed in both workspaces. The [browser walkthrough](../server/tests/browser.ts) passed against the production client, Express and an isolated MongoDB instance.
- Chrome verified registration, session restoration, all generator scenarios, grouping ten timeouts, history pagination, resolving and reopening the same issue on occurrence eleven, ignoring and reopening manually, dashboard totals, filters, sorting controls, theme switching, mobile navigation, key rotation, project switching, renaming, logout, login and archival. Browser coverage is limited to Chrome. Git metadata remains unavailable.

### Phase 7 — Final verification, cleanup and documentation (complete locally)

- Reviewed authorization, validation, TypeScript, dependencies, contracts and UI behavior. Fixed issue pagination resets, session navigation and component state cleanup, copy feedback and metadata redaction. Added [TypeScript examples](typescript-guide.md) and a [study plan](learning-roadmap.md).
- Both workspaces passed strict type checks, ESLint and builds. Vitest passed 44 tests in seven files after loopback access was enabled for isolated MongoDB and HTTP listeners. The built client passed the Chrome walkthrough.
- The [HTTP acceptance test](../server/tests/acceptance.test.ts) registered and logged in, created a project and sent one error plus ten repeats with its key. One issue had eleven distinct history entries. After resolution, event twelve reopened it. A second user could not access it. Rotation rejected the old key and accepted the replacement.
- The compiled API accepted the README cURL and Node examples on temporary local ports, grouped them together and enforced rotation. Git metadata was unavailable. No live deployment, external consumer deployment, load test or other browser engine was verified. See [limitations](../README.md#mvp-limits).
