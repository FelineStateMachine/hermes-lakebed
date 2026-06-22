# Lakebed Dashboard

## Purpose

A Hermes plugin dashboard that provides a web UI for managing the user's Lakebed capsules. The dashboard is served by the Hermes plugin (not deployed to Lakebed) and exposes the plugin's lakebed tools through an admin interface. Users can view registered capsules, inspect deploy state/logs/database contents, and trigger actions (create, dev, deploy, claim, inspect, token) that execute via the plugin's tool layer against the Lakebed CLI.

## Requirements

### Requirement: Plugin dashboard registration

The plugin SHALL register a dashboard route in Hermes that serves the lakebed admin UI.

#### Scenario: Dashboard access

- **GIVEN** the hermes-lakebed plugin is installed and enabled
- **WHEN** the user navigates to the plugin's dashboard URL
- **THEN** the lakebed admin UI is served as an HTML page with the capsule registry view

#### Scenario: Plugin not installed

- **GIVEN** the hermes-lakebed plugin is not installed
- **WHEN** the user attempts to access the dashboard URL
- **THEN** the route does not exist and Hermes returns a 404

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
- **AND** the dashboard list refreshes to show the new entry

#### Scenario: Remove a capsule

- **GIVEN** a registered capsule
- **WHEN** the user clicks "Remove" on a capsule entry
- **THEN** the capsule is removed from the registry (local files are not deleted)

### Requirement: Action execution

The dashboard SHALL let users trigger lakebed tool actions that execute via the plugin's tool layer against the Lakebed CLI.

#### Scenario: Trigger a deploy

- **GIVEN** a registered capsule
- **WHEN** the user clicks "Deploy" on a capsule
- **THEN** the plugin executes the `lakebed_deploy` tool against that capsule's directory
- **AND** the dashboard shows a loading state
- **AND** on completion, the result (deploy URL, deploy ID, claim status) is displayed and the capsule registry is updated

#### Scenario: Start dev server

- **GIVEN** a registered capsule
- **WHEN** the user clicks "Start Dev"
- **THEN** the plugin executes `lakebed_dev` against the capsule directory
- **AND** the dashboard shows the dev server URL and port
- **AND** the capsule status updates to "dev running"

#### Scenario: Action failure

- **GIVEN** a triggered action fails (e.g. deploy error, CLI not found)
- **WHEN** the tool returns an error
- **THEN** the dashboard displays the error message on the capsule's status
- **AND** the capsule status updates to "error"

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
- **AND** the dashboard displays table names, row counts, and row contents in a table view

### Requirement: Capsule state persistence

The dashboard SHALL persist capsule registry state across plugin restarts.

#### Scenario: Plugin restart

- **GIVEN** capsules have been registered
- **WHEN** the Hermes gateway restarts
- **THEN** the capsule registry is loaded from persistent storage and all entries are preserved

#### Scenario: Dev server status on restart

- **GIVEN** a dev server was running before a plugin restart
- **WHEN** the dashboard loads after restart
- **THEN** the dashboard checks whether the dev process is still alive
- **AND** updates the capsule status to "dev running" or "stopped" accordingly

### Requirement: Tool availability indicator

The dashboard SHALL indicate whether the Lakebed CLI is available.

#### Scenario: Lakebed CLI available

- **GIVEN** `npx lakebed --version` succeeds
- **WHEN** the dashboard loads
- **THEN** a status indicator shows "Lakebed CLI: available" and action buttons are enabled

#### Scenario: Lakebed CLI not available

- **GIVEN** `npx lakebed --version` fails
- **WHEN** the dashboard loads
- **THEN** a status indicator shows "Lakebed CLI: not found" and action buttons are disabled with a tooltip explaining the requirement
