# Noesis project instructions

These instructions apply throughout this workspace. Noesis is the Intelligent Error Monitoring & Incident Analysis Platform. Its tagline is “Understand beyond the error.”

## Architecture and stack

- Use MERN with strict TypeScript throughout the client, server and tests.
- Build a modular monolith with separate `client/` and `server/` directories directly under this root. Keep one Express API and organize backend code by feature. Separate routes, controllers, services, models and validation where appropriate.
- Use React, Vite, Tailwind CSS, React Router, TanStack Query, Zod, Recharts and Lucide React on the client.
- Use Node.js, Express, MongoDB, Mongoose, Zod, JWT and password hashing on the server.
- Use Vitest for tests and Supertest for HTTP integration tests.
- Do not introduce Redis, BullMQ, GenAI, RAG, WebSockets, SDKs or microservices during the MVP.

## Code and data

- Prioritize readable, explicit, maintainable code that a JavaScript developer learning TypeScript can follow. Avoid excessive abstractions and unnecessary design patterns.
- Avoid `any`, `@ts-ignore` and unnecessary type assertions. Prefer type narrowing and infer validated input types from Zod schemas.
- Use real backend data for the dashboard. Never fabricate statistics. Handle empty, loading and error states explicitly.
- Validate untrusted input with Zod at trust boundaries. Enforce validation on the server even when the client validates the same input.
- Implement authentication, resource-level authorization and consistent error handling. Check project access on every protected operation. Keep ingestion credentials separate from user authentication.
- Hash passwords securely. Never commit secrets or expose password hashes or API keys in logs, errors, source code or ordinary API responses. Show a generated key only to its authorized creator at issuance. Store only its digest and safe identifying metadata.

## Workflow

- Preserve existing unrelated work. Never delete files outside this workspace.
- Follow [the roadmap](docs/roadmap.md). Work only on the phase the user has authorized. Do not proceed to the next phase without explicit user instruction.
- After each phase, run relevant tests, lint, type checks and builds. Verify documentation changes directly when there is no runnable application.
- Report actual verification results, skipped checks, failures and blockers honestly. Explain any decisions the user needs to review.
