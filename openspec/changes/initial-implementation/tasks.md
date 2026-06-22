# Tasks: Initial Implementation

## 1. Toolset

- [ ] Create `plugin.yaml` with plugin metadata and tool registration
- [ ] Implement `lakebed_create` tool — scaffold capsule via `npx lakebed new`
- [ ] Implement `lakebed_dev` tool — start dev server as background process, poll readiness
- [ ] Implement `lakebed_db` tool — `db list` and `db dump` with structured JSON output
- [ ] Implement `lakebed_logs` tool — fetch structured runtime logs
- [ ] Implement `lakebed_deploy` tool — deploy, claim, re-deploy with `--json` parsing
- [ ] Implement `lakebed_inspect` tool — hosted manifest/metadata with auth
- [ ] Implement `lakebed_token` tool — create deploy-scoped and personal tokens
- [ ] Add `check_fn` for all tools gating on `npx lakebed --version` availability
- [ ] Register tools in plugin toolset

## 2. Skill

- [ ] Create `skills/lakebed-capsule-authoring/SKILL.md`
- [ ] Document server module boundaries (imports from `lakebed/server` only, no npm/Node built-ins)
- [ ] Document client module boundaries (imports from `lakebed/client`, `useAuth()` guard pattern)
- [ ] Document shared/ purity rules (no runtime APIs, DOM, Node, env, secrets)
- [ ] Document server-authority pattern (filter by `ctx.auth.userId`, re-check ownership in mutations)
- [ ] Document `.env.lakebed.server` handling (secrets never in client/shared)
- [ ] Document v0 limitations (no arbitrary npm, no file storage, in-memory DB resets on dev restart)

## 3. Dashboard — Backend

- [ ] Create plugin dashboard route registration (serves HTML at plugin URL)
- [ ] Implement capsule registry storage (plugin-local SQLite or JSON)
- [ ] Implement API endpoint: list capsules
- [ ] Implement API endpoint: register capsule (validate dir contains `server/index.ts` or `lakebed.json`)
- [ ] Implement API endpoint: remove capsule from registry
- [ ] Implement API endpoint: trigger action (calls plugin tool layer, returns result)
- [ ] Implement API endpoint: get capsule detail (metadata + deploy history)
- [ ] Implement API endpoint: get logs (calls `lakebed_logs` tool)
- [ ] Implement API endpoint: get database dump (calls `lakebed_db` tool)
- [ ] Implement CLI availability check endpoint
- [ ] Implement dev server liveness check on dashboard load

## 4. Dashboard — Frontend

- [ ] Create dashboard HTML page with capsule list view
- [ ] Implement capsule registration form (name + directory path)
- [ ] Implement per-capsule detail view with action buttons
- [ ] Implement action button handlers (deploy, dev, claim, inspect, token)
- [ ] Implement loading/error states for actions
- [ ] Implement log viewer (structured log entries)
- [ ] Implement database table viewer (table names, row counts, row contents)
- [ ] Implement CLI availability status indicator
- [ ] Implement capsule status badges (registered, dev running, deployed, error, stopped)
- [ ] Implement deploy history view per capsule

## 5. Integration & Testing

- [ ] Test toolset with a real capsule (create → dev → deploy → inspect)
- [ ] Test skill loads and constrains agent capsule authoring
- [ ] Test dashboard capsule registration and removal
- [ ] Test dashboard action triggers (deploy, dev, logs, db)
- [ ] Test dashboard state persistence across plugin restart
- [ ] Test CLI-not-available fallback (buttons disabled, indicator shown)
- [ ] Run `openspec validate --all --strict`
