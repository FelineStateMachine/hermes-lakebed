# Lakebed Tools

## Purpose

Provide Hermes Agent with first-class tools that wrap the Lakebed CLI, enabling the agent to scaffold, run, inspect, deploy, and manage Lakebed capsules from any conversation context. Also includes a skill that encodes v0 capsule authoring constraints so the agent produces capsules that compile and deploy correctly.

## Requirements

### Requirement: Lakebed CLI detection

The system SHALL detect whether the Lakebed CLI (`npx lakebed`) is available before exposing lakebed tools.

#### Scenario: Lakebed not installed

- **GIVEN** `npx lakebed --version` fails or is not found
- **WHEN** Hermes loads the toolset
- **THEN** no lakebed tools are exposed to the agent
- **AND** a diagnostic message is logged

#### Scenario: Lakebed available

- **GIVEN** `npx lakebed --version` succeeds
- **WHEN** Hermes loads the toolset
- **THEN** all lakebed tools are registered and available

### Requirement: Capsule creation

The system SHALL provide a `lakebed_create` tool that scaffolds a new capsule.

#### Scenario: Create from template

- **GIVEN** a capsule name and optional template (defaults to `todo`)
- **WHEN** the agent calls `lakebed_create`
- **THEN** `npx lakebed new <name> --template <template>` is executed
- **AND** the tool returns the capsule directory path, file structure, and git init status

#### Scenario: Create without git

- **GIVEN** the agent is inside an existing git repository
- **WHEN** `lakebed_create` is called
- **THEN** Lakebed's default behavior applies (no new git repo initialized)

### Requirement: Local dev server

The system SHALL provide a `lakebed_dev` tool that starts the local dev runtime.

#### Scenario: Start dev server

- **GIVEN** a capsule directory and optional port (defaults to 3000)
- **WHEN** the agent calls `lakebed_dev`
- **THEN** `npx lakebed dev --port <port>` is started as a background process
- **AND** the tool polls until the server is ready
- **AND** returns the port, local URL, and process session ID for log polling

#### Scenario: Dev server already running

- **GIVEN** a dev server is already running on the target port
- **WHEN** `lakebed_dev` is called
- **THEN** the tool returns the existing server info without starting a duplicate

### Requirement: Database inspection

The system SHALL provide a `lakebed_db` tool that inspects capsule database state.

#### Scenario: List tables

- **GIVEN** a running dev server or hosted deploy with available auth
- **WHEN** the agent calls `lakebed_db` with action `list`
- **THEN** `npx lakebed db list --port <port>` is executed
- **AND** the tool returns table names and row counts as structured JSON

#### Scenario: Dump table contents

- **GIVEN** a running dev server or hosted deploy
- **WHEN** the agent calls `lakebed_db` with action `dump`
- **THEN** `npx lakebed db dump --port <port>` is executed
- **AND** the tool returns all rows from all tables as structured JSON

### Requirement: Log inspection

The system SHALL provide a `lakebed_logs` tool that retrieves structured runtime logs.

#### Scenario: Fetch recent logs

- **GIVEN** a running dev server or hosted deploy
- **WHEN** the agent calls `lakebed_logs`
- **THEN** `npx lakebed logs --port <port>` is executed
- **AND** the tool returns structured log entries as JSON

### Requirement: Deployment

The system SHALL provide a `lakebed_deploy` tool that deploys a capsule to Lakebed's hosted runtime.

#### Scenario: Anonymous deploy

- **GIVEN** a capsule directory with no prior deploy
- **WHEN** the agent calls `lakebed_deploy`
- **THEN** `npx lakebed deploy --json` is executed
- **AND** the tool returns the deploy URL, deploy ID, and claim status

#### Scenario: Claim and re-deploy

- **GIVEN** a capsule that was anonymously deployed and needs server env or outbound fetch
- **WHEN** the agent calls `lakebed_deploy` with `claim: true`
- **THEN** `npx lakebed claim` is executed first
- **AND** then `npx lakebed deploy --json` re-deploys with source-backed server path
- **AND** the tool returns updated deploy URL and ownership status

#### Scenario: Owned deploy

- **GIVEN** the agent has run `lakebed auth login` and `lakebed.json` exists at the capsule root
- **WHEN** `lakebed_deploy` is called
- **THEN** `npx lakebed deploy --json` deploys as an owned app
- **AND** the tool returns the hosted URL

### Requirement: Hosted inspection

The system SHALL provide a `lakebed_inspect` tool that retrieves hosted deploy metadata.

#### Scenario: Inspect private deploy

- **GIVEN** a capsule directory with `lakebed.json` or `.lakebed/deploy.json`
- **WHEN** the agent calls `lakebed_inspect`
- **THEN** the CLI sends developer auth and returns full manifest, table names, logs, and usage

#### Scenario: Inspect public deploy

- **GIVEN** a deploy was created with `--public-inspect`
- **WHEN** the agent calls `lakebed_inspect`
- **THEN** only non-sensitive metadata is returned (app name, deploy ID, client bundle hash, runtime version)

### Requirement: Token management

The system SHALL provide a `lakebed_token` tool that creates deploy-scoped or personal tokens.

#### Scenario: Create CI token

- **GIVEN** an owned deploy exists
- **WHEN** the agent calls `lakebed_token` with scope `deploy` and name `github-actions`
- **THEN** `npx lakebed token create --name github-actions` is executed
- **AND** the tool returns the token value (marked as secret, shown once)

#### Scenario: Create personal token

- **GIVEN** the agent has run `lakebed auth login`
- **WHEN** the agent calls `lakebed_token` with scope `personal` and name `local-automation`
- **THEN** `npx lakebed token create --personal --name local-automation` is executed
- **AND** the tool returns the token value (marked as secret, shown once)

### Requirement: Capsule authoring skill

The system SHALL include a `lakebed-capsule-authoring` skill that loads when the agent creates or edits capsule code.

#### Scenario: Agent writes server code

- **GIVEN** the skill is loaded
- **WHEN** the agent edits `server/index.ts`
- **THEN** the skill enforces: imports only from `lakebed/server` and pure relative files, no arbitrary npm, no Node built-ins, server-authority pattern (filter by `ctx.auth.userId`, re-check ownership in mutations)

#### Scenario: Agent writes shared code

- **GIVEN** the skill is loaded
- **WHEN** the agent edits files in `shared/`
- **THEN** the skill enforces: pure TypeScript only, no runtime APIs, no DOM, no Node built-ins, no env values, no secrets, no `lakebed/server` or `lakebed/client` imports

#### Scenario: Agent writes client code

- **GIVEN** the skill is loaded
- **WHEN** the agent edits `client/index.tsx`
- **THEN** the skill enforces: imports from `lakebed/client` and Lakebed-provided Preact modules only, use `useAuth()` with `auth.isLoading` guard to prevent signed-out UI flash
