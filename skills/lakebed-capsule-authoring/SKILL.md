---
name: lakebed-capsule-authoring
description: "Author Lakebed capsules: v0 module boundaries, server-authority pattern, and CLI workflows. Use when creating, editing, or deploying Lakebed capsules."
version: 1.0.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [lakebed, capsules, typescript, preact, fullstack]
    related_skills: []
---

## Overview

Lakebed is an agent-native CLI and runtime for small full-stack TypeScript apps called **capsules**. A capsule directory IS the whole app: server contract, Preact client, shared types, and server env. Write code, run the CLI, inspect state, deploy.

## When to Use

Load this skill when creating, editing, debugging, or deploying Lakebed capsule code — anything involving `server/index.ts`, `client/index.tsx`, `shared/`, or Lakebed CLI commands.

## Capsule Structure (v0)

```
server/index.ts      # schema, queries, mutations, endpoints
client/index.tsx     # Preact UI entrypoint
shared/              # pure TypeScript shared by both sides
.env.lakebed.server  # optional server-only env vars
```

No `lakebed.config.ts` in v0.

## Module Boundaries

| Domain | Import Rule | Constraints |
|--------|-------------|-------------|
| **Server** (`server/`) | `lakebed/server` + pure relative files | No arbitrary npm. No Node built-ins. |
| **Client** (`client/`) | `lakebed/client` + Lakebed-provided Preact modules | No arbitrary npm. No Node built-ins. |
| **Shared** (`shared/`) | Pure TypeScript only | NO runtime APIs, DOM, Node built-ins, env values, secrets, or `lakebed/*` imports. |
| **App code** | Relative imports + Lakebed modules only | No third-party packages. |

## Server Contract

Define everything inside a single `capsule()` call in `server/index.ts`:

```typescript
import { capsule, table, string, boolean, query, mutation, endpoint } from "lakebed/server";

export default capsule({
  schema: {
    todos: table({
      text: string(),
      done: boolean().default(false),
      ownerId: string(),
    }),
  },

  queries: {
    todos: query((ctx) =>
      ctx.db.todos
        .where("ownerId", ctx.auth.userId)
        .orderBy("createdAt", "desc")
        .all()
    ),
  },

  mutations: {
    addTodo: mutation((ctx, text: string) => {
      ctx.db.todos.insert({ text, done: false, ownerId: ctx.auth.userId });
    }),

    toggleTodo: mutation((ctx, id: string) => {
      const todo = ctx.db.todos.get(id);
      if (!todo || todo.ownerId !== ctx.auth.userId) return; // re-check ownership
      ctx.db.todos.update(id, { done: !todo.done });
    }),
  },

  endpoints: {
    // optional external HTTP endpoints (see External Endpoints below)
  },
});
```

### ctx fields

| Field | Type | Description |
|-------|------|-------------|
| `ctx.auth` | `{ userId, ... }` | Authenticated user info. `userId` is `null` when anonymous. |
| `ctx.db` | DB handle | Access to schema tables for queries/mutations. |
| `ctx.env` | Record | Server-only env vars from `.env.lakebed.server`. |
| `ctx.log` | Logger | Structured logger; output visible via `npx lakebed logs`. |

## Server Authority Pattern (Critical)

**Every query that returns user-owned data must filter by `ctx.auth.userId`.**

**Every mutation that updates or deletes an existing row must RE-CHECK ownership** before modifying — query filtering alone is not sufficient because a client can pass any `id`.

Anonymous deploys run bundled JS in a restricted source runtime, but authorization checks remain authoritative. Never trust the client to pass the correct owner.

```typescript
mutations: {
  deleteTodo: mutation((ctx, id: string) => {
    const todo = ctx.db.todos.get(id);
    if (!todo) return;
    if (todo.ownerId !== ctx.auth.userId) return; // re-check ownership!
    ctx.db.todos.delete(id);
  }),
},
```

## Data API

Table methods available on `db.<table>`:

| Method | Description |
|--------|-------------|
| `.where(field, value)` | Filter rows by field equality |
| `.orderBy(field, "asc"\|"desc")` | Sort results |
| `.limit(n)` | Limit number of results |
| `.all()` | Return all matching rows |
| `.get(id)` | Fetch single row by id |
| `.insert({ ...fields })` | Create a new row |
| `.update(id, { ...fields })` | Update fields on existing row |
| `.delete(id)` | Delete row by id |

**Auto-included fields:** `id`, `createdAt`, `updatedAt` — do not set these manually.

**Field helpers:** `string()`, `boolean()`, `.default(value)`.

## Client Contract

```tsx
import { useQuery, useMutation, useAuth, SignInWithGoogle, signOut } from "lakebed/client";
import { Router, Routes, Route, Link, useParams } from "lakebed/client";

export default function App() {
  const auth = useAuth();

  // Prevent signed-out UI flash
  if (auth.isLoading) return <div>Loading…</div>;
  if (!auth.userId) {
    return <SignInWithGoogle />;
  }

  const { data: todos } = useQuery("listTodos");
  const addTodo = useMutation("addTodo");

  return (
    <Router>
      <nav><Link href="/">Home</Link></nav>
      <Routes>
        <Route path="/" element={<TodoList todos={todos} onAdd={addTodo} />} />
        <Route path="/:id" element={<TodoDetail />} />
      </Routes>
      <button onClick={() => signOut()}>Sign out</button>
    </Router>
  );
}
```

**Key rule:** Always check `auth.isLoading` before reading `auth.userId`. Rendering auth-dependent UI while `isLoading` is true causes a signed-out flash.

## External Endpoints

For webhooks and arbitrary HTTP:

```typescript
import { endpoint, json, text } from "lakebed/server";

endpoints: {
  webhook: endpoint({ method: "POST", path: "/webhook" }, async (ctx, req) => {
    const secret = ctx.env.WEBHOOK_SECRET;
    if (req.headers.get("x-signature") !== secret) {
      return text("unauthorized", { status: 401 });
    }
    const body = await req.json();
    ctx.db.events.insert({ source: "webhook", data: body });
    ctx.log.info("webhook received", { source: "webhook" });
    return json({ ok: true });
  }),
},
```

The `request` object provides: `method`, `path`, `url`, `headers.get()`, `query`, `text()`, `json()`, `bytes()`.

Use `.env.lakebed.server` for webhook secrets — never put secrets in `client/` or `shared/`.

## CLI Workflow

| Command | Purpose |
|---------|---------|
| `npx lakebed new <name> --template <t>` | Scaffold a new capsule |
| `npx lakebed dev [--port 3000]` | Local runtime (in-memory DB, resets on restart) |
| `npx lakebed db list / dump --port N` | Inspect tables and rows |
| `npx lakebed logs --port N` | View structured logs |
| `npx lakebed deploy [--json]` | Anonymous deploy (first) |
| `npx lakebed claim` | Take ownership of an anonymous deploy, then re-deploy |
| `npx lakebed auth login` | Owned deploys (writes `lakebed.json` with deployId) |
| `npx lakebed auth as <name>` | Set global guest identity for local dev |
| `npx lakebed token create --name X` | Deploy-scoped CI token |
| `npx lakebed token create --personal --name X` | Owner-wide token |
| `npx lakebed inspect <deploy-id> [--json]` | Hosted deploy metadata (requires deploy ID) |

## v0 Limitations

- No arbitrary npm imports in capsule code
- No Node built-ins in capsule modules
- No file storage in v0
- Local state (in-memory DB) resets when dev server restarts
- Anonymous deploys disable outbound server-side fetch
- `.env.lakebed.server` requires a claimed deploy before hosted env syncs

## Common Pitfalls

1. **Putting env values or secrets in `client/` or `shared/`** — only `.env.lakebed.server` holds secrets.
2. **Forgetting to re-check ownership in mutations** — query filtering alone is not enough; always `get(id)` → check `ownerId` → then update/delete.
3. **Importing from `lakebed/server` in `shared/` code** — `shared/` must be pure TypeScript with zero runtime imports.
4. **Using `auth.userId` without checking `auth.isLoading` first** — causes a signed-out UI flash.
5. **Expecting local DB to persist across dev restarts** — it doesn't; `npx lakebed dev` uses in-memory storage.
6. **Trying to use npm packages** — not supported in v0; only `lakebed/*` and relative imports.

## Verification Checklist

- [ ] `server/index.ts` imports only from `lakebed/server` and relative files
- [ ] `client/index.tsx` imports only from `lakebed/client`
- [ ] `shared/` contains pure TypeScript with no runtime imports
- [ ] All user-data queries filter by `ctx.auth.userId`
- [ ] All update/delete mutations re-check ownership before modifying
- [ ] `useAuth()` guarded with `auth.isLoading` before rendering auth-dependent UI
- [ ] Secrets only in `.env.lakebed.server`, never in `client/` or `shared/`
- [ ] No arbitrary npm imports or Node built-ins
