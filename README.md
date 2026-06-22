# hermes-lakebed

A Hermes Agent plugin for [Lakebed](https://lakebed.dev) — an agent-native CLI and runtime for small full-stack TypeScript apps called **capsules**.

## What this provides

1. **Toolset** — Hermes tools that wrap the Lakebed CLI (`create`, `dev`, `deploy`, `db`, `logs`, `inspect`, `token`). The agent can scaffold, run, inspect, and deploy capsules from chat.
2. **Skill** — `lakebed-capsule-authoring` encodes v0 capsule constraints (module boundaries, server-authority pattern, shared/ purity) so the agent writes capsules that compile and deploy.
3. **Dashboard** — A Hermes plugin dashboard (not a Lakebed capsule) that provides an admin UI for managing the user's capsules. Register capsules, view deploy state/logs/database, trigger actions through the plugin's tool layer.

## Architecture

```
[Plugin Dashboard UI]  ──── user clicks "Deploy" ────►  [Plugin Tool Layer]
                                                                |
                                                                v
                                                         [Lakebed CLI]
                                                         npx lakebed deploy
                                                                |
                                                         result + status
                                                                |
[Plugin Dashboard UI]  ◄── poll / refresh ───────────── [Result displayed]
```

The dashboard is served by the Hermes plugin. Actions execute through the plugin's tools directly — no webhook round-trip. The agent can also use the tools independently from chat.

## Status

Spec stage — see `openspec/`.
