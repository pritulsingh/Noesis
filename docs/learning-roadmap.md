# Learning Noesis

Start by following [local setup](../README.md#local-development) and generating a timeout in a disposable project. Keep the browser Network panel open. Compare the generator request with the [external ingestion example](../README.md#send-errors-from-a-service). Both ultimately call the same service.

## Ten files in recommended reading order

| Step | File | Question to answer |
| --- | --- | --- |
| 1 | [server/tests/acceptance.test.ts](../server/tests/acceptance.test.ts) | Which responses prove the issue reopened? |
| 2 | [server/src/app.ts](../server/src/app.ts) | Where do browser and reporting requests diverge? |
| 3 | [server/src/auth/session.ts](../server/src/auth/session.ts) | How does a cookie become a public user? |
| 4 | [server/src/projects/service.ts](../server/src/projects/service.ts) | Which conditions protect reads and writes? |
| 5 | [server/src/projects/api-key.ts](../server/src/projects/api-key.ts) | How does a key identify one active project? |
| 6 | [server/src/ingest/validation.ts](../server/src/ingest/validation.ts) | Which values survive parsing? |
| 7 | [server/src/ingest/fingerprint.ts](../server/src/ingest/fingerprint.ts) | Which differences produce a new group? |
| 8 | [server/src/ingest/service.ts](../server/src/ingest/service.ts) | Where does atomicity end? |
| 9 | [server/src/issues/dashboard.ts](../server/src/issues/dashboard.ts) | Which collection supplies each total? |
| 10 | [client/src/api.ts](../client/src/api.ts) | How does the browser validate responses? |

Then follow the query from `client/src/Home.tsx` to the charts and from `client/src/Issues.tsx` to status changes. Use the [TypeScript guide](typescript-guide.md) alongside the source.

## Follow one error from request to screen

1. `server/src/server.ts` parses environment settings, starts Express and initiates Mongoose connection. In `app.ts` the ingestion router is mounted before the general 16 KiB parser.
2. `POST /api/ingest` reaches [routes.ts](../server/src/ingest/routes.ts). The process counts attempts per IP (120 per minute, then 429). Database unavailability returns 503.
3. `requireApiKey` checks the header format, hashes the key and queries for a matching active project. On failure it returns 401. On success it sets `res.locals.projectId`.
4. The route parses JSON with a 32 KiB limit. Oversized bodies return 413 and malformed JSON returns 400. The [controller](../server/src/ingest/controller.ts) checks the media type (415) and parses the strict payload. Schema violations reach the shared 400 handler.
5. `ingest` records server receipt time. `recordIssue` waits for [Issue](../server/src/ingest/issue.model.ts) initialization, converts the project ID to an ObjectId and computes the fingerprint.
6. The pure function trims each field, collapses whitespace, lowercases and hashes the JSON array of service then message with SHA-256. The project ID scopes the lookup separately.
7. An atomic pipeline upsert matches the unique project and fingerprint pair. It preserves the initial message and service, writes severity, increments the count, tracks earliest and latest receipt times and sets open unless ignored. A duplicate on this grouping index retries once without insertion.
8. The returned issue ID links a new [Occurrence](../server/src/ingest/occurrence.model.ts) containing the same receipt time and optional stack and metadata. Failure here can leave the issue updated with no matching history row. A retry can count again.
9. The controller returns 201 with `issueId`, `occurrenceId`, `occurrenceCount` and `status`. Unexpected write errors produce a generic 500.
10. The signed-in owner refreshes Overview. The dashboard reads persisted occurrences and grouped issues. Opening history checks project ownership and issue membership before [redacting response text](../server/src/issues/presentation.ts). The generator instead enters the shared ingestion service after session, ownership and scenario validation, then the client invalidates project queries.

## Ten manual coding exercises

Use a practice copy and isolated test data. Run `npm run typecheck` and the relevant tests after each exercise.

1. Write a table-driven fingerprint test for tabs, punctuation and different service names.
2. Write a schema test that compares an omitted stack trace, a blank trace and a valid trace.
3. Build a typed fixture factory for valid payloads with optional overrides.
4. Write a test showing that changing severity alone keeps the issue ID.
5. Write a test for a valid project key paired with a forbidden client-supplied project ID.
6. Write a test for the order of history records sharing a timestamp.
7. Model the three status transitions as a small pure function in a scratch file and compare its outputs with the database behavior.
8. Write a test comparing counts around midnight UTC on a month boundary.
9. Create a local React component that displays a typed occurrence with missing optional fields.
10. Extend a practice copy of the browser walkthrough to check that switching projects clears the previous issue search.

