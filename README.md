# Noesis

**Understand beyond the error.**

Intelligent Error Monitoring & Incident Analysis Platform.

The name comes from the Greek *noēsis*, meaning intellectual understanding or cognition. It reflects the goal of understanding software failures, investigating root causes and helping developers resolve incidents.

Noesis groups errors by project, service and message. Owners can search issues, review individual occurrences and stack traces, resolve or ignore issues, and track severity and seven days of activity. A matching error reopens a resolved issue. The test generator uses the same persistence path as external clients.

## Architecture

This npm workspace contains a React SPA and a modular Express API, both in strict TypeScript. React Router handles navigation, TanStack Query caches responses, and Recharts renders MongoDB statistics. Zod validates server inputs and client responses. The API owns authorization, grouping and Mongoose writes. A browser uses a short-lived session cookie. A reporting service uses a project key.

See [architecture and API reference](docs/architecture.md), [TypeScript examples](docs/typescript-guide.md) and [learning roadmap](docs/learning-roadmap.md).

## Local development

Use Node.js 24, npm 11 and MongoDB Community Server (verified with 7.0.30). Start MongoDB as described below before running the development servers. Run these commands from the repository root on a fresh checkout.

```sh
npm ci
npm run dev
```

Open http://localhost:5173/ and choose **Create account**. Use the exact origin configured in CLIENT_ORIGIN. Vite proxies requests under `/api` to Express. Press Ctrl+C to stop both processes.

### MongoDB

The default connection targets the local `noesis` database. To keep using an existing database, set `MONGODB_URI` in `server/.env` to its current URI before startup. Changing the default leaves existing records in their original database. Noesis does not migrate them automatically. If you already run MongoDB on port 27017, no additional setup is needed. To run an installed MongoDB Community Server manually, use a separate terminal from the project root.

```sh
mkdir -p .data/db
mongod --dbpath .data/db --bind_ip 127.0.0.1 --port 27017
```

Start MongoDB before the API. If the initial connection fails, the API stays available. Check the URI and start the database, then restart the API. Registration stores users in the configured database.

### Optional overrides

Both workspaces have local defaults. To customize them, copy the relevant `.env.example` to `.env` in the same directory. Restart development after changes.

| File | Variable | Default |
| --- | --- | --- |
| server/.env | PORT | 4000 |
| server/.env | MONGODB_URI | mongodb://127.0.0.1:27017/noesis |
| server/.env | CLIENT_ORIGIN | http://localhost:5173 |
| server/.env | NODE_ENV | development |
| server/.env | JWT_SECRET | Generated on startup in development |
| client/.env | API_TARGET | http://127.0.0.1:4000 |

If you change PORT, update API_TARGET to match. Keep credentials in the server environment only. Never commit .env files. The server uses Node's built-in environment file loader, and existing process variables take precedence.

## Root commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run Vite and the API with automatic reload |
| `npm run typecheck` | Check both workspaces including server tests without emitting files |
| `npm run lint` | Run ESLint on both workspaces |
| `npm test` | Run Vitest and Supertest with an isolated mongod |
| `npm run test:browser` | Build the client and run the isolated Chrome walkthrough |
| `npm run build` | Build the client and compile the server to their respective dist directories |
| `npm start` | Run the compiled API after building |

Tests require a local mongod executable at `/usr/bin/mongod` or the path set in `MONGOMS_SYSTEM_BINARY`. No running database is needed for tests.

For a deployment, set `NODE_ENV=production`, an exact HTTPS `CLIENT_ORIGIN` and a `JWT_SECRET` generated from at least 32 random bytes and encoded as hex as described in [the authentication guide](docs/architecture.md). Then serve `client/dist` with a static web server, route `/api` to Express and send other client routes to `index.html`. The Vite development proxy runs only in development.

## Verify the connection

With both processes running, compare the direct API and the development proxy.

```sh
curl -i http://127.0.0.1:4000/api/health
curl -i http://localhost:5173/api/health
```

HTTP 200 means the API is alive. The separate `database` field reports the current Mongoose connection state. When the connection is ready, both requests return the following JSON.

```json
{"status":"ok","database":"connected"}
```

To exercise validation after building, run `PORT=invalid npm start` in a POSIX shell. Startup should fail with a message naming PORT.

## Try the workspace

1. Register with a password of 15–128 characters, then create a project. Save its one-time API key securely. The built-in generator works with your session.
2. Choose **Test generator** and **10 repeated errors**. Open the issue and check its occurrence history. Use a fresh project for predictable counts.
3. Resolve the issue. Generate a single database timeout. The same issue should reopen with 11 occurrences. Ignored issues remain ignored.
4. Check Overview for updated totals and seven UTC days of activity. Use Refresh for external changes. The issue list supports message search, exact service, status, severity and sortable column headers.
5. Open Settings for integration examples. Set NOESIS_KEY on the consuming server. Rotating the key revokes the old value immediately. Deleting a project archives its history.

The browser check uses a temporary local database and serves the built client with the Express app on an ephemeral loopback port. It requires Chrome at `/usr/bin/google-chrome` or a compatible browser path in `CHROME_BIN`. Set `UI_SHOTS=yes` for optional local screenshots in `server/.data/`. The test does not use the application database.

## Send errors from a service

Use a fresh project for this example. In Bash, paste the one-time key when prompted. This keeps it out of shell history and the curl arguments. Use HTTPS beyond local development.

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

For Node.js 24, save this example as `send.mjs`. Supply NOESIS_KEY through your service's secret store. For a local test, run `read -rs NOESIS_KEY`, paste the key, press Enter, then run `NOESIS_KEY="$NOESIS_KEY" node send.mjs` followed by `unset NOESIS_KEY`.

```js
const key = process.env.NOESIS_KEY
if (!key) throw new Error('Set NOESIS_KEY')
const response = await fetch('http://127.0.0.1:4000/api/ingest', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
  body: JSON.stringify({
    message: 'Database connection timeout',
    service: 'payment-service',
    severity: 'high',
  }),
})
if (!response.ok) throw new Error('Ingestion failed with HTTP ' + response.status)
console.log(await response.json())
```

Run both against the same new project. Expect one grouped issue with two occurrences because optional fields do not affect grouping. To reproduce the full two-user acceptance scenario run `npm test -w server -- tests/acceptance.test.ts`.

For management requests, retain the cookie from `POST /api/auth/login` and include the configured Origin on writes. For example, in the signed-in browser's developer console on an Overview page, run the following to read the newest project's dashboard.

```js
const { projects } = await fetch('/api/projects').then(r => r.json())
if (projects.length) {
  const dashboard = await fetch('/api/projects/' + projects[0].id + '/dashboard')
  console.log(await dashboard.json())
}
```

## MVP limits

- Sessions expire after 15 minutes. Logout clears the cookie. Copied tokens can remain valid until expiry. IP throttles live in each API process and can group users behind a proxy.
- Each project has one non-expiring key. Rotation replaces it immediately. Archiving hides retained history. Strip secrets before sending errors because response redaction is incomplete and stored text can contain sensitive values.
- Issue updates and history insertion are separate writes. Failures can leave counters ahead of persisted history, and repeat submissions count again. The dashboard counts persisted events. Test events affect those totals.
- Review [consistency limits](docs/architecture.md#consistency-limits) before connecting a service. Local checks do not establish deployment readiness.

## Code guide

- Start with `server/src/app.ts`. Supertest imports the Express app factory without starting a persistent listener or connecting to MongoDB.
- `server/src/server.ts` handles startup. Zod parses settings in `server/src/env.ts`. TypeScript's NodeNext mode resolves local .js imports to TypeScript sources while preserving valid paths for compiled Node modules.
- `client/src/main.tsx` mounts the router and query provider. See `client/src/api.ts` for Zod response schemas and inferred types. `client/src/Home.tsx` loads the dashboard and charts. `client/src/Issues.tsx` manages query parameters, history and status actions.
- See [the roadmap](docs/roadmap.md) for phase boundaries.
