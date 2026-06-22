# Proposal: Initial Implementation

## Summary

Build the complete hermes-lakebed plugin: a toolset wrapping the Lakebed CLI, a capsule-authoring skill, and a Hermes plugin dashboard for managing capsules through an admin UI.

## Motivation

Lakebed is designed so agents treat the capsule directory as the whole app and the CLI as the control plane. A Hermes plugin that wraps this CLI gives the agent first-class capsule management — scaffold, dev, inspect, deploy — from any conversation. The dashboard extends this with a visual admin surface: register capsules, view state, trigger actions, all executing through the plugin's tool layer.

## Scope

Three components, built in order:

1. **Toolset** (`tools/lakebed_*.py` + `toolsets.py` registration) — 7 tools wrapping the Lakebed CLI: `lakebed_create`, `lakebed_dev`, `lakebed_db`, `lakebed_logs`, `lakebed_deploy`, `lakebed_inspect`, `lakebed_token`. Each maps 1:1 to a CLI command, returns structured JSON, and gates on CLI availability via `check_fn`.

2. **Skill** (`skills/lakebed-capsule-authoring/SKILL.md`) — Encodes v0 constraints: module boundaries (server/client/shared import rules), no arbitrary npm/Node built-ins, server-authority pattern, shared/ purity, env handling, `useAuth()` guard pattern.

3. **Dashboard** — Hermes plugin dashboard (HTML/JS frontend + plugin backend API). Serves a capsule registry, per-capsule detail view, action buttons that call the plugin tools, log/database inspectors, CLI availability indicator, and persistent state across restarts.

## Out of scope

- Deploying the dashboard to Lakebed (it's a Hermes plugin dashboard)
- Multi-user capsule sharing
- Capsule source code editor (the agent handles code via tools/terminal)
- Webhook-based agent triggers (actions execute directly through plugin tools)

## Dependencies

- Lakebed CLI available via `npx lakebed`
- Hermes plugin system (`plugin.yaml`, tool registration, dashboard route registration)
- Plugin-local persistent storage for capsule registry (SQLite or JSON file)
