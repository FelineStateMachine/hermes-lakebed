# Tasks: Initial Implementation

## 1. Toolset

- [x] Create `plugin.yaml` with plugin metadata and tool registration
- [x] Implement `lakebed_create` tool — scaffold capsule via `npx lakebed new`
- [x] Implement `lakebed_dev` tool — start dev server as background process, poll readiness
- [x] Implement `lakebed_db` tool — `db list` and `db dump` with structured JSON output
- [x] Implement `lakebed_logs` tool — fetch structured runtime logs
- [x] Implement `lakebed_deploy` tool — deploy, claim, re-deploy with `--json` parsing
- [x] Implement `lakebed_inspect` tool — hosted manifest/metadata with auth
- [x] Implement `lakebed_token` tool — create deploy-scoped and personal tokens
- [x] Add `check_fn` for all tools gating on `npx lakebed --version` availability
- [x] Register tools in plugin toolset

## 2. Skill

- [x] Create `skills/lakebed-capsule-authoring/SKILL.md`
- [x] Document server module boundaries (imports from `lakebed/server` only, no npm/Node built-ins)
- [x] Document client module boundaries (imports from `lakebed/client`, `useAuth()` guard pattern)
- [x] Document shared/ purity rules (no runtime APIs, DOM, Node, env, secrets)
- [x] Document server-authority pattern (filter by `ctx.auth.userId`, re-check ownership in mutations)
- [x] Document `.env.lakebed.server` handling (secrets never in client/shared)
- [x] Document v0 limitations (no arbitrary npm, no file storage, in-memory DB resets on dev restart)

## 3. Dashboard — Backend

- [x] Create plugin dashboard route registration (manifest.json with tab path)
- [x] Implement capsule registry storage (plugin-local SQLite at `<hermes_home>/lakebed.db`)
- [x] Implement API endpoint: list capsules
- [x] Implement API endpoint: register capsule (validate dir contains `server/index.ts` or `lakebed.json`)
- [x] Implement API endpoint: remove capsule from registry
- [x] Implement API endpoint: trigger action (calls plugin tool layer, returns result)
- [x] Implement API endpoint: get capsule detail (metadata + deploy history)
- [x] Implement API endpoint: get logs (calls `lakebed_logs` tool)
- [x] Implement API endpoint: get database dump (calls `lakebed_db` tool)
- [x] Implement CLI availability check endpoint
- [x] Implement dev server liveness check on dashboard load

## 4. Dashboard — Frontend

- [x] Create dashboard page with capsule list view
- [x] Implement capsule registration form (name + directory path)
- [x] Implement per-capsule detail view with action buttons
- [x] Implement action button handlers (deploy, dev, claim, inspect)
- [x] Implement loading/error states for actions
- [x] Implement log viewer (structured log entries)
- [x] Implement database table viewer (table names, row counts, row contents)
- [x] Implement CLI availability status indicator
- [x] Implement capsule status badges (registered, dev running, deployed, error, stopped)
- [x] Implement deploy history view per capsule (job list in detail tab)

## 5. Integration & Testing

- [x] Test toolset with a real capsule (create → dev → db list → db dump → logs)
- [ ] Test skill loads and constrains agent capsule authoring
- [ ] Test dashboard capsule registration and removal
- [ ] Test dashboard action triggers (deploy, dev, logs, db)
- [ ] Test dashboard state persistence across plugin restart
- [x] Test CLI-not-available fallback (check_fn gates tools; dashboard shows indicator)
- [x] Run `openspec validate --all --strict`
