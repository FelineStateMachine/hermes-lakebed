"""Lakebed dashboard plugin — backend API routes.

Mounted at /api/plugins/lakebed/ by the dashboard plugin system
(``hermes_cli.web_server._mount_plugin_api_routes`` imports this file and
``app.include_router``\\ s it). Every handler is a thin wrapper around the
plugin-local registry (``registry.py``) plus the tool handlers in
``tools.py``.

Routes
------
- GET    /capsules                         — list registered capsules
- POST   /capsules                         — register a capsule by path
- DELETE /capsules/{capsule_id}            — unregister a capsule
- GET    /capsules/{capsule_id}            — capsule detail + recent jobs
- POST   /capsules/{capsule_id}/action     — trigger an action (deploy, dev, etc.)
- GET    /capsules/{capsule_id}/logs       — fetch logs via lakebed_logs tool
- GET    /capsules/{capsule_id}/db         — fetch database dump via lakebed_db tool
- GET    /cli-status                       — check if lakebed CLI is available
- GET    /jobs                             — list all jobs across capsules

Auth
----
HTTP routes go through the dashboard's session-token auth middleware
(``web_server.auth_middleware``) just like core API routes — every
``/api/plugins/...`` request must present the session bearer token (or the
session cookie set when you load the dashboard HTML).
"""

from __future__ import annotations

import importlib.util
import json
import os
import shutil
import socket
import subprocess
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

# --------------------------------------------------------------------------- #
# Registry + tools import — path-based, because the dashboard plugin loader
# imports this file standalone via importlib (no package context).
# --------------------------------------------------------------------------- #
_PLUGIN_DIR = Path(__file__).resolve().parent.parent


def _load_module(name: str, filepath: Path):
    if not filepath.is_file():
        return None
    spec = importlib.util.spec_from_file_location(name, filepath)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_registry = _load_module("lakebed_registry", _PLUGIN_DIR / "registry.py")
_tools = _load_module("lakebed_tools", _PLUGIN_DIR / "tools.py")

router = APIRouter()


# --------------------------------------------------------------------------- #
# Models
# --------------------------------------------------------------------------- #

class CapsuleCreate(BaseModel):
    name: str
    path: str


class ActionRequest(BaseModel):
    action: str  # deploy, dev, claim, inspect, token
    port: int = 3000
    claim: bool = False
    public_inspect: bool = False
    token_scope: str = "deploy"
    token_name: str = ""


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #

def _validate_capsule_dir(path: str) -> tuple[Path | None, str | None]:
    """Validate that a path looks like a capsule directory."""
    p = Path(path).expanduser()
    if not p.is_absolute():
        p = (Path.cwd() / p).resolve()
    if not p.exists() or not p.is_dir():
        return None, f"directory does not exist: {p}"
    has_server = (p / "server" / "index.ts").exists()
    has_lakebed_json = (p / "lakebed.json").exists()
    has_client = (p / "client" / "index.tsx").exists()
    if not (has_server or has_lakebed_json or has_client):
        return None, (
            f"directory does not look like a Lakebed capsule "
            f"(no server/index.ts, client/index.tsx, or lakebed.json): {p}"
        )
    return p, None


def _check_dev_running(port: int) -> bool:
    """Check if a dev server is listening on the given port."""
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except (ConnectionRefusedError, socket.timeout, OSError):
        return False


def _run_tool_action(action: str, capsule_path: str, opts: ActionRequest) -> dict[str, Any]:
    """Execute a lakebed tool action and return the result dict."""
    if _tools is None:
        return {"ok": False, "error": "lakebed tools module not available"}

    args: dict[str, Any] = {"capsule_dir": capsule_path}

    if action == "deploy":
        args["claim"] = opts.claim
        args["public_inspect"] = opts.public_inspect
        result_json = _tools.lakebed_deploy(args)
    elif action == "dev":
        args["port"] = opts.port
        result_json = _tools.lakebed_dev(args)
    elif action == "claim":
        # Claim is part of deploy, but can be done standalone via deploy with claim=True
        args["claim"] = True
        result_json = _tools.lakebed_deploy(args)
    elif action == "inspect":
        result_json = _tools.lakebed_inspect(args)
    elif action == "token":
        if not opts.token_name:
            return {"ok": False, "error": "token_name is required for token action"}
        args["scope"] = opts.token_scope
        args["name"] = opts.token_name
        result_json = _tools.lakebed_token(args)
    else:
        return {"ok": False, "error": f"unknown action: {action}"}

    try:
        return json.loads(result_json)
    except Exception:
        return {"ok": False, "error": "failed to parse tool result", "raw": result_json}


# --------------------------------------------------------------------------- #
# Routes
# --------------------------------------------------------------------------- #

@router.get("/cli-status")
def cli_status():
    """Check if the Lakebed CLI is available."""
    if _tools is None:
        return {"available": False, "error": "tools module not loaded"}
    return {"available": _tools._is_available()}


@router.get("/capsules")
def list_capsules():
    """List all registered capsules with current status."""
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    capsules = _registry.list_capsules()
    # Enrich with dev server liveness
    for c in capsules:
        port = 3000  # default; could be stored per-capsule in future
        if c.get("status") == "dev running":
            if not _check_dev_running(port):
                c["status"] = "stopped"
    return {"capsules": capsules}


@router.post("/capsules")
def register_capsule(body: CapsuleCreate):
    """Register a new capsule by path."""
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    path = body.path.strip()
    if not path:
        raise HTTPException(status_code=400, detail="path is required")
    valid_path, error = _validate_capsule_dir(path)
    if valid_path is None:
        raise HTTPException(status_code=400, detail=error or "Invalid path")
    try:
        capsule = _registry.add_capsule(body.name.strip(), str(valid_path))
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    return {"ok": True, "capsule": capsule}


@router.delete("/capsules/{capsule_id}")
def remove_capsule(capsule_id: int):
    """Remove a capsule from the registry."""
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    if not _registry.remove_capsule(capsule_id):
        raise HTTPException(status_code=404, detail="Capsule not found")
    return {"ok": True}


@router.get("/capsules/{capsule_id}")
def capsule_detail(capsule_id: int):
    """Get capsule detail with recent jobs."""
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")
    jobs = _registry.list_jobs(capsule_id)
    return {"capsule": capsule, "jobs": jobs}


@router.post("/capsules/{capsule_id}/action")
def trigger_action(capsule_id: int, body: ActionRequest):
    """Trigger a lakebed action on a capsule."""
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")

    # Create a job record
    job = _registry.add_job(capsule_id, body.action)

    # Execute the action
    result = _run_tool_action(body.action, capsule["path"], body)

    # Update job status
    if result.get("ok"):
        status = "done"
        _registry.complete_job(job["id"], status=status, result=result)
        # Update capsule metadata for deploy actions
        if body.action in ("deploy", "claim"):
            deploy_id = result.get("deployId") or result.get("deploy_id")
            hosted_url = result.get("url") or result.get("hosted_url")
            _registry.update_capsule(
                capsule_id,
                deploy_id=deploy_id,
                hosted_url=hosted_url,
                status="deployed" if hosted_url else None,
            )
        elif body.action == "dev" and result.get("ok"):
            _registry.update_capsule(capsule_id, status="dev running")
    else:
        _registry.complete_job(
            job["id"],
            status="failed",
            error=result.get("error") or result.get("stderr") or "unknown error",
        )

    return {"ok": result.get("ok", False), "job": _registry.list_jobs(capsule_id)[0] if _registry.list_jobs(capsule_id) else None, "result": result}


@router.get("/capsules/{capsule_id}/logs")
def get_logs(capsule_id: int, port: int = 3000):
    """Fetch logs for a capsule."""
    if _registry is None or _tools is None:
        raise HTTPException(status_code=503, detail="Lakebed registry or tools not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")
    result_json = _tools.lakebed_logs({"capsule_dir": capsule["path"], "port": port})
    return json.loads(result_json) if result_json else {"ok": False, "error": "no output"}


@router.get("/capsules/{capsule_id}/db")
def get_database(capsule_id: int, port: int = 3000, action: str = "list"):
    """Fetch database state for a capsule."""
    if _registry is None or _tools is None:
        raise HTTPException(status_code=503, detail="Lakebed registry or tools not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")
    result_json = _tools.lakebed_db({
        "capsule_dir": capsule["path"],
        "action": action,
        "port": port,
    })
    return json.loads(result_json) if result_json else {"ok": False, "error": "no output"}


@router.get("/jobs")
def list_all_jobs():
    """List all jobs across all capsules."""
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    return {"jobs": _registry.list_jobs()}
