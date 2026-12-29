# TypeScript in Noesis

Read these excerpts beside their source. Some show only a declaration or the start of a function. For each experiment, use a temporary edit, inspect the editor or run `npm run typecheck` from the root, then undo the edit. A type check does not execute your code. Use the isolated tests when checking runtime behavior.

## 1. Interfaces

[`server/src/auth/service.ts`](../server/src/auth/service.ts#L6)

```ts
export interface PublicUser {
  id: string
  name: string
  email: string
}
```

An interface describes required properties. Every PublicUser has three strings.

**Why here?** The publicUser function builds this small response explicitly. That mapping keeps the hash private. An interface alone cannot strip runtime fields.

**Try it.** Add a required displayName string to PublicUser. Find the first return value that no longer fits.

## 2. Type aliases

[`server/src/auth/session.ts`](../server/src/auth/session.ts#L64)

```ts
export type Session = ReturnType<typeof createSession>
```

A type alias gives another type a name. typeof refers to the function type here. ReturnType extracts what the function returns.

**Why here?** Routes can accept the session helpers without restating every method signature.

**Try it.** Hover Session. Compare its members with the object returned by createSession.

## 3. Discriminated unions

[`client/src/Projects.tsx`](../client/src/Projects.tsx#L10)

```tsx
type Action = { kind: 'Create' } | { kind: 'Rename' | 'Delete' | 'Rotate key'; target: Project }
```

The vertical bar allows alternatives. The kind field identifies which alternative applies. Only existing-project actions have a target.

**Why here?** A create dialog can open before a project exists. Rename and deletion need a real project.

**Try it.** Assign { kind: "Delete" } to a temporary Action variable. Which missing field does TypeScript identify?

## 4. Generics

[`client/src/api.ts`](../client/src/api.ts#L23)

```ts
export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  method = 'GET',
  body?: unknown,
): Promise<T> {
```

T stands for the output of the supplied Zod schema. Awaiting the promise gives the caller a value of that type.

**Why here?** One HTTP helper can check very different responses and preserve their individual types.

**Try it.** In a scratch function in this file, hover the result of awaiting api("/example", z.string()). Change the schema to z.number() and compare. Do not call the function.

## 5. Optional properties

[`client/src/Projects.tsx`](../client/src/Projects.tsx#L11)

```tsx
interface Props {
  projects: Project[]
  user: User
  active?: Project
  settings?: boolean
}
```

A question mark lets the caller omit a property. Reading active may yield undefined.

**Why here?** The projects page also serves a new account that has no active project.

**Try it.** Read active.id before checking active. Compare the diagnostic with active?.id and inspect the resulting type.

## 6. Narrowing unknown errors

[`server/src/ingest/service.ts`](../server/src/ingest/service.ts#L7)

```ts
function isGroupingConflict(error: unknown) {
  if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) return false
  const pattern: unknown = error.keyPattern
```

An unknown value requires a check before property access. The early return leaves a MongoServerError on the next line.

**Why here?** Only a specific duplicate index conflict should trigger a retry. The remaining code also checks the index fields.

**Try it.** Move the keyPattern read before the guard and inspect the error.

## 7. Inference

[`server/src/ingest/fingerprint.ts`](../server/src/ingest/fingerprint.ts#L8)

```ts
const pair = [normalize(service), normalize(message)]
return createHash('sha256').update(JSON.stringify(pair)).digest('hex')
```

Both calls return strings, so TypeScript infers a string array for pair.

**Why here?** The intermediate type follows the normalization function. The array preserves field boundaries when serialized.

**Try it.** Try pair.push(42) before hashing. Then try reversing the two strings. Which mistake can the compiler detect?

## 8. Zod validation and inferred payloads

[`server/src/ingest/validation.ts`](../server/src/ingest/validation.ts#L22)

```ts
export const payloadSchema = z.strictObject({
  message: textField(1000),
  service: textField(100),
  severity: severitySchema,
  stackTrace: textField(16000).optional(),
  metadata: metadataSchema.optional(),
})

export type Payload = z.infer<typeof payloadSchema>
```

The schema executes at runtime when the controller parses JSON. z.infer derives the static Payload type from its output.

**Why here?** An HTTP caller can send arbitrary fields. strictObject rejects extras and the field schemas enforce limits before persistence.

**Try it.** In a temporary Vitest test compare safeParse on a valid payload and one with a client-supplied projectId. Inspect success for both.

## 9. Literal unions from a schema

[`server/src/ingest/validation.ts`](../server/src/ingest/validation.ts#L3)

```ts
export const severitySchema = z.enum(['low', 'medium', 'high', 'critical'])
export const statusSchema = z.enum(['open', 'resolved', 'ignored'])
export type Severity = z.infer<typeof severitySchema>
export type IssueStatus = z.infer<typeof statusSchema>
```

Each enum lists exact string values. The inferred Severity and IssueStatus types accept only their respective values.

**Why here?** A spelling mismatch in a typed payload is caught during development. External JSON is checked by the same schema at runtime.

**Try it.** Assign "urgent" to a temporary Severity variable, then try "critical".

## 10. Express request and response types

[`server/src/ingest/controller.ts`](../server/src/ingest/controller.ts#L5)

```ts
export async function ingestError(req: Request, res: Response<unknown, { projectId: string }>) {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: { message: 'Expected application/json' } })
  }
  const payload = payloadSchema.parse(req.body)
  const result = await ingest(res.locals.projectId, payload)
  return res.status(201).json(result)
}
```

Request supplies HTTP helpers. The first Response parameter describes the body and the second describes res.locals. Here the response body type is broad and projectId is a string.

**Why here?** Key middleware supplies the project ID. The annotation tells the controller what to expect, while the router must actually run the middleware first.

**Try it.** Pass res.locals.projectId.length as the first ingest argument. Compare it with the parameter type in the service.

## 11. Mongoose types

[`server/src/projects/project.model.ts`](../server/src/projects/project.model.ts#L19)

```ts
export type ProjectRecord = InferSchemaType<typeof projectSchema> & { _id: Types.ObjectId }
```

InferSchemaType reads the Mongoose schema. The intersection operator & adds the ObjectId field expected on a saved record.

**Why here?** Database IDs are objects while the public project uses a string. The serializer makes this conversion explicit.

**Try it.** In the project service, assign project._id to a local string variable. Compare with project._id.toString().

## 12. React props

[`client/src/Projects.tsx`](../client/src/Projects.tsx#L18)

```tsx
export function Projects({ projects, active, user, settings }: Props) {
  const [action, set] = useState<Action>()
```

React passes one props object. Destructuring gives each field its declared type. The state hook also uses the Action union for the dialog.

**Why here?** The router must supply the current user and project list to this component. Optional settings lets it reuse the project controls.

**Try it.** Find a Projects call in client/src/main.tsx and omit the user prop. Read the diagnostic at the call site.

## 13. Async return types

[`server/src/auth/service.ts`](../server/src/auth/service.ts#L46)

```ts
export async function findUser(id: string): Promise<PublicUser | null> {
  const user = await User.findById(id)
  return user ? publicUser(user) : null
}
```

An async function returns a promise. Once awaited, the result is a PublicUser or null. A database error can also reject the promise.

**Why here?** A valid token can refer to a user who no longer exists. Callers must handle absence before reading user fields.

**Try it.** Remove null from the declared result type. See which branch of the conditional conflicts with that promise.
