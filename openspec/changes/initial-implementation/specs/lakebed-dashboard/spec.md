## ADDED Requirements

### Requirement: Plugin dashboard registration

The plugin SHALL register a dashboard route in Hermes that serves the lakebed admin UI.

#### Scenario: Dashboard access

- **GIVEN** the hermes-lakebed plugin is installed and enabled
- **WHEN** the user navigates to the plugin's dashboard URL
- **THEN** the lakebed admin UI is served as an HTML page with the capsule registry view

### Requirement: Capsule registry

The dashboard SHALL maintain a registry of known capsules, stored in plugin-local state.

#### Scenario: View capsule list

- **GIVEN** one or more capsules have been registered
- **WHEN** the user opens the dashboard
- **THEN** the capsule list view shows each capsule with name, local directory path, deploy ID, hosted URL, last deploy timestamp, and current status

#### Scenario: Register a capsule

- **GIVEN** the user provides a capsule name and local directory path
- **WHEN** the user clicks "Register Capsule" in the UI
- **THEN** the plugin validates the directory contains a `server/index.ts` or `lakebed.json`
- **AND** the capsule is added to the registry

### Requirement: Action execution

The dashboard SHALL let users trigger lakebed tool actions that execute via the plugin's tool layer against the Lakebed CLI.

#### Scenario: Trigger a deploy

- **GIVEN** a registered capsule
- **WHEN** the user clicks "Deploy" on a capsule
- **THEN** the plugin executes the `lakebed_deploy` tool against that capsule's directory
- **AND** on completion, the result (deploy URL, deploy ID, claim status) is displayed and the capsule registry is updated

#### Scenario: Start dev server

- **GIVEN** a registered capsule
- **WHEN** the user clicks "Start Dev"
- **THEN** the plugin executes `lakebed_dev` against the capsule directory
- **AND** the dashboard shows the dev server URL and port

### Requirement: Per-capsule detail view

The dashboard SHALL show a detail view for each registered capsule.

#### Scenario: View capsule details

- **GIVEN** a registered capsule
- **WHEN** the user clicks on a capsule in the list
- **THEN** the detail view shows: capsule metadata, deploy history, current hosted URL, dev server status, and action buttons

#### Scenario: View logs

- **GIVEN** a capsule with a running dev server or hosted deploy
- **WHEN** the user clicks "View Logs" in the detail view
- **THEN** the plugin executes `lakebed_logs` and the dashboard displays structured log entries

#### Scenario: View database

- **GIVEN** a capsule with a running dev server or hosted deploy
- **WHEN** the user clicks "View Database" in the detail view
- **THEN** the plugin executes `lakebed_db` with action `list` then `dump`
- **AND** the dashboard displays table names, row counts, and row contents

### Requirement: Capsule state persistence

The dashboard SHALL persist capsule registry state across plugin restarts.

#### Scenario: Plugin restart

- **GIVEN** capsules have been registered
- **WHEN** the Hermes gateway restarts
- **THEN** the capsule registry is loaded from persistent storage and all entries are preserved

### Requirement: Tool availability indicator

The dashboard SHALL indicate whether the Lakebed CLI is available.

#### Scenario: Lakebed CLI available

- **GIVEN** `npx lakebed --version` succeeds
- **WHEN** the dashboard loads
- **THEN** a status indicator shows "Lakebed CLI: available" and action buttons are enabled

#### Scenario: Lakebed CLI not available

- **GIVEN** `npx lakebed --version` fails
- **WHEN** the dashboard loads
- **THEN** a status indicator shows "Lakebed CLI: not found" and action buttons are disabled
