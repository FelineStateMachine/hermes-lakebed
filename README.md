# hermes-lakebed

A Hermes Agent plugin for [Lakebed](https://lakebed.dev) — an agent-native CLI and runtime for small full-stack TypeScript apps called **capsules**.

## What this provides

| Component | Description |
|---|---|
| **7 Tools** | Wrap the Lakebed CLI so the agent can scaffold, run, inspect, deploy, and manage capsules from chat or subagents |
| **Skill** | `lakebed-capsule-authoring` — encodes v0 capsule constraints (module boundaries, server-authority pattern, shared/ purity) so the agent writes capsules that compile and deploy |
| **Dashboard** | Hermes plugin dashboard with admin UI — register capsules, view deploy state/logs/database, trigger actions via icon buttons |

## Architecture

```
[Dashboard UI]  ──── icon click ────►  [Plugin Tool Layer]  ────►  [Lakebed CLI]
                                              │                         │
                                              │                    npx lakebed deploy
                                              │                         │
[Dashboard UI]  ◄── refresh ─────────── [Result + DB persistence]
```

The dashboard is served by the Hermes plugin — not a Lakebed capsule. Actions execute through the plugin's tool layer directly. The agent can also use the tools independently from chat. Deploy metadata (URL, expiry, limits, inspect URLs) is persisted to SQLite and shown on the dashboard without needing a separate inspect call.

## Tools

| Tool | CLI Command | What it does |
|---|---|---|
| `lakebed_create` | `npx lakebed new <name> --template <t>` | Scaffold a capsule from template |
| `lakebed_dev` | `npx lakebed dev --port <p>` | Start dev server (background, readiness polling) |
| `lakebed_db` | `npx lakebed db list/dump --port <p>` | Inspect tables and rows |
| `lakebed_logs` | `npx lakebed logs --port <p>` | Fetch structured runtime logs |
| `lakebed_deploy` | `npx lakebed deploy --json` | Anonymous/claimed deploy with JSON parsing |
| `lakebed_inspect` | `npx lakebed inspect <deploy-id> --json` | Hosted deploy metadata (reads deploy ID from `.lakebed/deploy.json`) |
| `lakebed_token` | `npx lakebed token create --name <n>` | Deploy-scoped or personal CI tokens |

All tools are gated by `check_fn` — they only appear when `npx lakebed --version` succeeds.

**Not wrapped (intentional):** `auth login` and `auth as` — these are user interactions the agent handles via terminal, not tool wrappers.

## Dashboard

Single-capsule view model (like the openspec plugin): dropdown selector in toolbar, one active capsule shown in detail below.

**Toolbar:** Capsule dropdown · Refresh icon · CLI badge · Trash icon (delete) · Plus icon (register)

**Detail action icons:**
- **Share** (deploy) — disabled when capsule already has a hosted URL
- **Play/Stop** (dev server) — toggles based on running state; prevents double-start
- **Magnifying glass** (inspect) — fetches and persists hosted metadata
- **Chain link** (claim) — disabled when no deploy ID

**Detail tabs:**
- **Jobs** — action history with status badges and results
- **Logs** — parsed structured entries (level, timestamp, data) — not raw JSON
- **Database** — progressive disclosure: table list first, click to expand rows, capped at 50 per table with "Show all"
- **Inspect** — structured metadata (name, deploy ID, policy, endpoints, mutations, queries)
- **Limits** — deploy limits as key-value grid

**State persistence:** SQLite at `<hermes_home>/lakebed.db` — capsules table (name, path, deploy_id, hosted_url, expires_at, claim_url, inspect_urls, limits, endpoints, inspect_policy, dev_pid, dev_port) + jobs table. Survives gateway restarts. Dev server liveness is checked on load.

## Skill

`lakebed-capsule-authoring` loads when the agent creates or edits capsule code. Covers:

- v0 module boundaries (server/client/shared import rules)
- Server-authority pattern (filter by `ctx.auth.userId`, re-check ownership in mutations)
- Data API (`where(field, value)`, `orderBy(field, "asc"|"desc")`, `limit`, `all`, `get`, `insert`, `update`, `delete`)
- Client hooks (`useQuery`, `useMutation`, `useAuth` with `isLoading` guard)
- External endpoints (webhooks, `ctx.log`, env secrets)
- CLI workflow reference
- v0 limitations (no npm, no Node built-ins, no file storage, in-memory DB resets)

## Installation

```bash
# From source
hermes plugins install FelineStateMachine/hermes-lakebed --enable

# Or manually
cp -r hermes-lakebed ~/.hermes/plugins/lakebed
hermes plugins enable lakebed
```

Requires `npx lakebed` to be available (tools are hidden until the CLI is detected).

## Project structure

```
hermes-lakebed/
├── plugin.yaml                    # manifest: 7 tools
├── __init__.py                    # register() — wires schemas to handlers + skill
├── schemas.py                     # 7 tool schemas (what the LLM sees)
├── tools.py                       # 7 tool handlers (wraps npx lakebed)
├── registry.py                    # SQLite capsule + job store
├── skills/
│   └── lakebed-capsule-authoring/
│       └── SKILL.md              # v0 constraints, module boundaries, CLI reference
├── dashboard/
│   ├── manifest.json             # /lakebed tab route
│   ├── plugin_api.py             # FastAPI routes (CRUD, actions, logs, db, inspect)
│   └── dist/
│       ├── index.js              # React IIFE — single-capsule view, icon actions
│       └── style.css             # theme-aware (shadcn tokens)
└── openspec/                     # specs + change proposals
```

## License

MIT
