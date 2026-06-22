"""Lakebed Hermes tool schemas."""

CAPSULE_DIR_PROP = {
    "type": "string",
    "description": (
        "Path to the capsule directory. Use an absolute path when known."
    ),
}

LAKEBED_CREATE = {
    "name": "lakebed_create",
    "description": (
        "Scaffold a new Lakebed capsule from a template. Runs "
        "'npx lakebed new <name> --template <template>'. Returns the capsule "
        "directory path and file structure."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "name": {
                "type": "string",
                "description": "Name of the capsule to create.",
            },
            "template": {
                "type": "string",
                "description": "Template to scaffold from. Defaults to 'todo'.",
            },
            "parent_dir": {
                "type": "string",
                "description": (
                    "Directory to create the capsule in. Defaults to current "
                    "working directory."
                ),
            },
        },
        "required": ["name"],
    },
}

LAKEBED_DEV = {
    "name": "lakebed_dev",
    "description": (
        "Start the Lakebed local dev server for a capsule. Runs "
        "'npx lakebed dev --port <port>' as a background process. Returns "
        "the dev server URL, port, and process info. The database is "
        "in-memory and resets on restart."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "capsule_dir": CAPSULE_DIR_PROP,
            "port": {
                "type": "integer",
                "description": "Port for the dev server. Defaults to 3000.",
            },
        },
        "required": ["capsule_dir"],
    },
}

LAKEBED_DB = {
    "name": "lakebed_db",
    "description": (
        "Inspect the database of a running Lakebed capsule. Use action "
        "'list' to list tables and row counts, or 'dump' to dump all "
        "table contents."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "capsule_dir": CAPSULE_DIR_PROP,
            "action": {
                "type": "string",
                "enum": ["list", "dump"],
                "description": "Inspection action. Defaults to 'list'.",
            },
            "port": {
                "type": "integer",
                "description": "Port the dev server is running on. Defaults to 3000.",
            },
        },
        "required": ["capsule_dir"],
    },
}

LAKEBED_LOGS = {
    "name": "lakebed_logs",
    "description": (
        "Fetch structured runtime logs from a running Lakebed capsule dev "
        "server or hosted deploy."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "capsule_dir": CAPSULE_DIR_PROP,
            "port": {
                "type": "integer",
                "description": "Port the dev server is running on. Defaults to 3000.",
            },
        },
        "required": ["capsule_dir"],
    },
}

LAKEBED_DEPLOY = {
    "name": "lakebed_deploy",
    "description": (
        "Deploy a Lakebed capsule to the hosted runtime. Runs "
        "'npx lakebed deploy --json'. If claim is true, runs "
        "'npx lakebed claim' first to take ownership of an anonymous "
        "deploy, then re-deploys with source-backed server path. Returns "
        "deploy URL, deploy ID, and claim status."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "capsule_dir": CAPSULE_DIR_PROP,
            "claim": {
                "type": "boolean",
                "description": "Claim an anonymous deploy before re-deploying. Defaults to false.",
            },
            "public_inspect": {
                "type": "boolean",
                "description": "Make hosted inspection public. Defaults to false.",
            },
            "api_url": {
                "type": "string",
                "description": "Custom Lakebed API origin.",
            },
        },
        "required": ["capsule_dir"],
    },
}

LAKEBED_INSPECT = {
    "name": "lakebed_inspect",
    "description": (
        "Retrieve hosted deploy metadata for a capsule. The CLI sends "
        "developer auth from lakebed.json or .lakebed/deploy.json. Private "
        "deploys return full manifest, table names, logs, and usage. Public "
        "deploys return only non-sensitive metadata."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "capsule_dir": CAPSULE_DIR_PROP,
        },
        "required": ["capsule_dir"],
    },
}

LAKEBED_TOKEN = {
    "name": "lakebed_token",
    "description": (
        "Create a Lakebed token for CI or automation. Use scope 'deploy' "
        "for a deploy-scoped CI credential, or 'personal' for an "
        "owner-wide credential."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "capsule_dir": CAPSULE_DIR_PROP,
            "scope": {
                "type": "string",
                "enum": ["deploy", "personal"],
                "description": "Token scope. Defaults to 'deploy'.",
            },
            "name": {
                "type": "string",
                "description": (
                    "Token name, e.g. 'github-actions' or 'local-automation'."
                ),
            },
        },
        "required": ["capsule_dir", "name"],
    },
}
