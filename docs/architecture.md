# Noesis API architecture

User sessions protect project management. Project keys authenticate error ingestion. The browser workspace uses same-origin API requests.

## Database relationships

```mermaid
erDiagram
    User ||--o{ Project : owns
    Project ||--o{ Issue : groups
    Issue ||--o{ Occurrence : records
    User {
        ObjectId _id
        string email
        string passwordHash
    }
    Project {
        ObjectId _id
        ObjectId ownerId
        string apiKeyHash
        date archivedAt
    }
    Issue {
        ObjectId _id
        ObjectId projectId
        string fingerprint
        string status
        number occurrenceCount
    }
    Occurrence {
        ObjectId _id
        ObjectId issueId
        date occurredAt
    }
```

The diagram shows selected fields. MongoDB stores references as ObjectIds. The API enforces ownership along this chain. An issue can temporarily have no occurrences between the two writes or after an insertion failure.

## HTTP contract

Use the Vite proxy at `http://localhost:5173/api` during development. Send JSON for registration and login. All auth POSTs require the exact configured `Origin`, including logout. Browsers provide this automatically. For a direct API client, explicitly send `Origin: http://localhost:5173` and retain cookies between requests.

| Route | Input | Success |
| --- | --- | --- |
| POST /api/auth/register | name, email, password | 201 with user and session cookie |
| POST /api/auth/login | email, password | 200 with user and session cookie |
| GET /api/auth/me | Session cookie | 200 with current user |
| POST /api/auth/logout | No body required | 204 with expired cookie, even if already logged out |

Success bodies contain only `{ "user": { "id": "...", "name": "...", "email": "..." } }`. Errors use `{ "error": { "message": "..." } }`. Invalid input returns 400, invalid credentials or sessions 401, rejected origins 403, duplicate emails 409, oversized bodies 413, throttled attempts 429 and unavailable database connections 503. Unexpected errors use a generic 500 response.

## Request flow

1. [Shared middleware](../server/src/middleware.ts) checks the origin and applies credentialed CORS. [Auth routes](../server/src/auth/routes.ts) share a rate limiter between registration and login.
2. [Controllers](../server/src/auth/controllers.ts) parse JSON bodies with [Zod schemas](../server/src/auth/validation.ts). Names are trimmed to 1–100 characters. Emails are trimmed and lowercased. Registration passwords must be 15–128 characters and whitespace is preserved. Unexpected fields are rejected.
3. The [service](../server/src/auth/service.ts) hashes passwords with Argon2id using a fresh library-generated salt, 19 MiB of memory, two iterations and parallelism one, following [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). The [User model](../server/src/auth/user.model.ts) adds timestamps and a unique email index. Registration waits for index initialization and handles duplicate writes. Login explicitly selects the normally excluded hash for verification. A public field list controls the response.
4. [Session handling](../server/src/auth/session.ts) signs a 15-minute HS256 JWT containing the user ID as subject, issuer `noesis`, audience `noesis-api`, issue time and expiry. Only the cookie carries the token. The middleware verifies the algorithm, signature, issuer, audience, age, expiry and subject before loading the user from MongoDB. It places the public user in Express response locals for the controller.
5. Logout expires the cookie using the same path and attributes. The React client clears private query data on logout or expiry.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Express
    participant M as MongoDB
    B->>A: Login with Origin and JSON credentials
    A->>M: Find normalized email and select hash
    M-->>A: User record
    A->>A: Verify password and sign JWT
    A-->>B: Public user and HTTP-only session cookie
    B->>A: GET project issues with cookie
    A->>A: Verify session claims
    A->>M: Load user and check active project ownership
    alt Owned
        A->>M: Query issues by project ID
        A-->>B: Issues and pagination
    else Missing or inaccessible project
        A-->>B: 404
    end
    B->>A: Logout with Origin
    A-->>B: 204 and expired cookie
```

## Browser and deployment boundaries

- Cookies are host-only, HTTP-only, SameSite=Strict and scoped to `/`. The cookie is named `noesis` locally. Production adds Secure and names it `__Host-noesis`. Use HTTPS and a same-site client and API. Prefer a single origin with an API proxy. Direct cross-origin fetch calls need `credentials: 'include'`.
- Configure one exact CLIENT_ORIGIN without a trailing slash. Auth POSTs reject missing, null and foreign origins. GET requests do not change state. This follows the [OWASP origin verification approach](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html). CORS controls browser response access. The server also enforces origin checks before mutations. XSS on the trusted origin could still issue requests.
- Set NODE_ENV=production explicitly when deploying. Supply an HTTPS CLIENT_ORIGIN and an independently generated JWT_SECRET with at least 32 random bytes encoded as hex. Store it in the server environment. The schema enforces a minimum string length of 32 and cannot assess randomness. Development and test generate a temporary key when none is provided. Restarting with a different key invalidates sessions.
- Avoid recording Cookie, Set-Cookie, passwords or request bodies in proxy logs or monitoring. Do not enable verbose database query logging for auth.

## Limitations

- Logout clears the browser cookie. A previously copied token remains valid until expiry unless the signing key changes or the account disappears. There is no revocation list, refresh flow or per-device session management.
- The process-local limit is 20 registration and login requests combined per IP every 15 minutes. It counts successes too. Restarts reset it and multiple processes do not share counters. Express uses the direct peer IP. Behind a proxy, users may share a limit. Configure trusted proxy hops for the actual deployment before relying on client IPs.
- Login returns the same message for unknown emails and incorrect passwords. Registration reveals an existing account through 409. Email verification, password recovery and multifactor authentication are outside this phase.

## Test isolation

Run `npm test`. The server tests import the app factory without executing server startup. The authentication, project, ingestion, issue and acceptance suites each launch a separate local mongod on a temporary loopback port with a fresh directory under server/. They connect only to the runner-generated URI, ignore the application database settings and stop the process with cleanup after testing. The default binary is /usr/bin/mongod. Set MONGOMS_SYSTEM_BINARY to an alternative absolute path if necessary.

## Project ownership

All six routes use the same verified user session as `/api/auth/me`. POST, PATCH and DELETE require the configured Origin. [Project controllers](../server/src/projects/controllers.ts) derive the owner exclusively from the authenticated user. [Database operations](../server/src/projects/service.ts) filter on that owner and active status, plus the project ID for individual operations. Updates apply the ownership condition in the write itself.

| Route | Input | Result |
| --- | --- | --- |
| GET /api/projects | None | 200 with `{ projects }`, newest first |
| POST /api/projects | JSON with name only | 201 with `{ project, apiKey }` |
| GET /api/projects/:projectId | None | 200 with `{ project }` |
| PATCH /api/projects/:projectId | JSON with name only | 200 with `{ project }` |
| DELETE /api/projects/:projectId | No body | 204, archives and removes the key digest |
| POST /api/projects/:projectId/rotate-key | No body | 200 with `{ project, apiKey }` |

Public projects contain id, name, ownerId, createdAt and updatedAt. Names are trimmed to 1–100 characters. IDs must be 24 hexadecimal characters. Malformed IDs or invalid input return 400. Missing sessions return 401. Missing, archived and other users' projects all return the same 404 response. The owner cannot be reassigned. There is no restore endpoint.

The [Project model](../server/src/projects/project.model.ts) indexes ownerId, archivedAt, createdAt and _id together for the active list and uses MongoDB's default _id index for individual lookups. A unique sparse index supports digest lookup while allowing multiple archived records without a digest.

## Project API key lifecycle

1. Creation and rotation generate 32 random bytes with Node crypto and encode them in base64url with an `rl_` prefix. The response includes the raw key once and sets `Cache-Control: no-store`. Save the key in a server-side secret store. Exclude X-API-Key and issuance response bodies from logs.
2. Only the SHA-256 digest of the full key is stored. Keys are random high-entropy values. Human passwords continue to use Argon2id. Ordinary project queries exclude the digest, and public responses use an explicit field list.
3. [Key middleware](../server/src/projects/api-key.ts) validates the X-API-Key header, looks up the digest on an active project and sets `res.locals.projectId`. Missing, invalid or superseded keys return 401. A project key grants no user session or management access. The ingestion route uses this middleware.
4. Rotation replaces the digest in one write. Subsequent checks reject the old key. Concurrent rotations leave only the last write valid. Requests already authenticated can finish. If an issuance response is lost, rotate again. Archiving unsets the digest and marks the project inactive in one write.

Each active project has one key. Keys have no automatic expiry, grace period or separate revocation endpoint. Rotate promptly if a key is exposed and update the consuming service. Project lists are currently unpaginated.

## Error ingestion

Run `npm run dev` at the repository root with MongoDB available. Create a project or rotate its key, then use the one-time key at the hidden Bash prompt. The header is passed through standard input to keep the key out of the curl command line. Use HTTPS outside local development.

```bash
read -rs -p 'Project API key: ' NOESIS_KEY
printf '\n'
printf 'X-API-Key: %s\n' "$NOESIS_KEY" | curl --silent --show-error --fail-with-body \
  --header @- --header 'Content-Type: application/json' \
  --data '{
    "message": "Database connection timeout",
    "service": "payment-service",
    "severity": "high",
    "stackTrace": "Error: Database connection timeout",
    "metadata": {"environment": "development"}
  }' http://127.0.0.1:4000/api/ingest
unset NOESIS_KEY
```

Each successful POST returns HTTP 201 with `issueId`, `occurrenceId`, `occurrenceCount` and `status`. Repeating this example preserves the issue ID, creates a new occurrence ID and increases the count. A session cookie alone cannot authorize ingestion.

### Request and write sequence

```mermaid
flowchart TD
  A[POST /api/ingest] --> B{Within IP limit?}
  B -->|No| R[429]
  B -->|Yes| C{Database connected?}
  C -->|No| U[503]
  C -->|Yes| D{Key matches active project?}
  D -->|No| E[401]
  D -->|Yes| F{Bounded JSON and valid Zod payload?}
  F -->|No| G[400, 413 or 415]
  F -->|Yes| H[Capture server time and hash normalized pair]
  H --> I[Wait for index and atomically upsert issue by project and fingerprint]
  I -->|Grouping index conflict| J[Retry once without upsert]
  I -->|Success| K[Insert occurrence with issue ID]
  J -->|Success| K
  I -->|Other write failure| L[500]
  J -->|Failure| L
  K -->|Failure| M[500 with issue update retained]
  K -->|Success| N[201 with IDs, count and status]
```

### Limits and data handling

- [Ingestion routes](../server/src/ingest/routes.ts) allow 120 attempts per IP per minute per process, including invalid keys. Clients behind one proxy can share this allowance. The limiter resets on restart.
- JSON bodies have a 32 KiB limit. [Validation](../server/src/ingest/validation.ts) requires nonblank message and service strings up to 1,000 and 100 characters respectively. Severity must be low, medium, high or critical. The optional stackTrace limit is 16,000 characters. Clients cannot supply project IDs, issue IDs, status, counts or timestamps.
- Optional metadata accepts only environment, release, region and requestId. Values must be short labels of 1–100 characters using ASCII letters, digits or `._:/-`. Unknown keys, nested data and arrays are rejected. Strings matching the Noesis key format are rejected. Remove sensitive data before sending. Free text and label values can still contain unrelated credentials or personal information.

### Grouping and status

The pure [fingerprint function](../server/src/ingest/fingerprint.ts) trims both fields, replaces runs of whitespace with one space and lowercases each string. It hashes the UTF-8 JSON array `[normalizedService, normalizedMessage]` with SHA-256. Array serialization preserves field boundaries even when inputs contain delimiters. Case and whitespace differences merge. Numbers and punctuation remain significant. Stack traces, severity and metadata do not affect grouping.

The unique `(projectId, fingerprint)` index isolates projects. [One atomic update](../server/src/ingest/service.ts) keeps the first stored display text, uses the severity of the latest write, increments the count and takes the minimum and maximum server receipt times. New and resolved issues become open. Ignored issues stay ignored and continue accumulating occurrences. A competing first insertion that loses the unique-index race retries once with insertion disabled. Other errors are not retried.

The pipeline wraps input text in `$literal` so MongoDB treats leading dollar signs as text. It uses `$ifNull` for initial values, `$add` for the counter, `$min` and `$max` for receipt times and `$cond` for status. The service waits for `Issue.init()` before the upsert. Only MongoDB error 11000 with both grouping fields in the key pattern qualifies for the retry.

### Consistency limits

Each [occurrence](../server/src/ingest/occurrence.model.ts) is stored separately with its issue ID, receipt time and optional details. An index on issueId and descending occurredAt supports history lookups. No event array grows inside the issue document.

The issue update and occurrence insertion are separate writes with no multi-document transaction. A crash or failed insertion can leave the issue count ahead of stored history and can leave an issue reopened. A failed insertion returns 500. There is no rollback, automatic repair or idempotency key. Retrying after an error or lost response may count the same submission again. A request authenticated before key rotation or archiving can finish.

## Issue management and dashboard APIs

Use `/api/projects/:projectId` as the prefix for these routes. Each requires a session cookie. PATCH also requires the configured Origin and a JSON body. An ingestion key cannot authorize these calls.

| Method and suffix | Success body |
| --- | --- |
| GET /issues | `{ issues, pagination }` |
| GET /issues/:issueId | `{ issue, recentOccurrences }` with up to five newest occurrences |
| PATCH /issues/:issueId/status | `{ issue }` after updating only status |
| GET /issues/:issueId/occurrences | `{ occurrences, pagination }` ordered newest first |
| GET /dashboard | `{ totalIssues, statusCounts, totalOccurrences, severityDistribution, recentIssues, dailyActivity }` |

All five return 200 on success. Invalid query fields, IDs or bodies return 400. Missing sessions return 401. PATCH from a missing or foreign Origin returns 403. Missing or inaccessible records return 404.

### Ownership and archival

The [nested router](../server/src/issues/routes.ts) inherits the project ID and session checks. Its owner guard reads the project by ID, authenticated owner and `archivedAt: null`. An individual issue must match both its own ID and that project ID, including when updating status. History is queried by issue ID only after that check. A user who owns multiple projects cannot mix their IDs.

DELETE continues to archive the parent and unset its API key in a single update. The entire history inherits this archive state through the active-project check. Subsequent dashboard, issue and history requests return 404, ingestion fails authentication and no child rows are physically deleted. This preserves history without a partial multi-collection delete. Requests that already passed the owner or key check can finish. There is no data purge or restoration endpoint.

### Filters, pagination and response fields

Example request suffix

```text
/issues?search=timeout&service=payment-service&severity=high&status=open&sortBy=occurrenceCount&order=desc&page=1&limit=20
```

- [Zod validation](../server/src/issues/validation.ts) accepts integers from 1 to 1,000,000 for page and 1 to 100 for limit. Both lists default to page 1 and limit 20. The response includes numeric page, limit, total and totalPages. An empty result has zero pages. A page beyond the last returns an empty list.
- [Issue queries](../server/src/issues/service.ts) combine all supplied filters. Search matches a case-insensitive literal substring of the stored message, with a maximum of 200 characters. Service matches the complete stored service case-insensitively. Both escape regular expression metacharacters. Severity and status use the ingestion enums.
- Sort by lastSeen (default), firstSeen or occurrenceCount. Order is desc by default or asc. The ID breaks ties in the same direction. MongoDB applies sort, skip and limit, while countDocuments uses the same filter. Large offsets and unanchored text searches can be expensive. Separate reads can observe different writes during concurrent ingestion.
- Send exactly `{"status":"resolved"}`, `{"status":"open"}` or `{"status":"ignored"}`. An atomic update leaves the count and seen times intact. Ingestion still reopens resolved issues and preserves ignored status. Concurrent status and ingestion writes follow MongoDB write order.
- Issue responses include id, projectId, message, service, fingerprint, severity, status, occurrenceCount, firstSeen and lastSeen. Occurrence responses contain id, occurredAt and optional stackTrace and metadata. The [response serializers](../server/src/issues/presentation.ts) remove control characters and redact recognizable tokens, credentials in URLs and common secret assignments. Allowed metadata values pass through the same text redaction as stack traces. Invalid historical metadata is omitted using the ingestion allowlist. Redaction is best-effort and does not alter stored data. Render text as plain text and strip sensitive information at the source.

### Database indexes and dashboard aggregation

- The existing unique projectId and fingerprint index supports grouping. Three compound issue indexes begin with projectId, followed by one supported sort field and _id descending. Reverse scans support ascending order. Additional service, severity, status and message filters may require scanning project records.
- The occurrence index on issueId, occurredAt descending and _id descending supports history ordering and lookup by issue. Existing installations may retain the earlier two-field index. No index is dropped automatically by this change.
- [Dashboard queries](../server/src/issues/dashboard.ts) match the project ObjectId before grouping. One aggregation groups issues by status and severity. The service adds counts across groups to produce totalIssues, statusCounts and severityDistribution. All categories start at zero. A separate indexed query returns the five most recently seen issues, including resolved and ignored ones.
- A second aggregation joins issues to occurrences by issueId using a MongoDB 5.0+ lookup pipeline. Within each issue it counts records through request time by UTC calendar date. Today and the previous six dates get separate buckets. Earlier records share a single bucket. The pipeline unwinds these small groups and sums them across issues. The response fills missing dates with zeros in chronological order as `{ date: "YYYY-MM-DD", count }`.
- totalOccurrences sums all buckets including older history. It counts saved occurrence records and can differ from summed issue counters after an interrupted ingestion. Dashboard queries are independent reads without a snapshot. Computing an exact total scans matching history on every call. No cache is used.

## Frontend and test generation

React Router protects /projects and the project routes under /p/:id. The client restores the user with GET /api/auth/me. TanStack Query rechecks an active session once a minute while the page is visible. A 401 from a protected API clears the signed-in state. Project IDs in session storage select the last workspace per user. Local storage holds the theme preference. Issued raw keys exist only in component state while the dialog is open. The integration snippets reference a server environment variable.

Project lists are scoped by user. Dashboard, issue lists, details and occurrence pages use query keys beginning with the project ID after the project namespace. Status changes and test generation invalidate that project's queries. The dashboard reads the API's fixed seven-day UTC series. Issue timestamps are formatted in the browser's local time zone. The UI offers manual refresh and does not stream events.

### POST /api/projects/:projectId/test-errors

The [generator](../server/src/projects/generator.ts) requires the same authenticated owner, active project and allowed Origin as other project mutations. It accepts a strict JSON object with a single type field. Valid values are database, auth, external, runtime, random and repeat. The process-local limit is 20 requests per IP per minute.

Random selects one of the four scenarios. Repeat submits the database timeout ten times sequentially. The server validates the selected payload with the ingestion schema and calls the same ingestion service for each occurrence. The response is HTTP 201 with the final ingestion result and generated count. No key is sent by the browser. The metadata records environment test and release noesis-generator.

Test events persist, affect real statistics and follow the existing grouping and status rules. Matching service and message values can merge with production issues. Prefer a separate test project. The batch is not transactional. A failed request can leave earlier submissions stored.
