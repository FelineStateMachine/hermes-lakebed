"""Lakebed dashboard plugin — backend API routes.

Mounted at /api/plugins/lakebed/ by the dashboard plugin system.

Routes
------
- GET    /capsules                                — list registered capsules
- POST   /capsules                                — register a capsule by path
- DELETE /capsules/{capsule_id}                   — unregister a capsule
- GET    /capsules/{capsule_id}                   — capsule detail + recent jobs
- POST   /capsules/{capsule_id}/action             — trigger an action (deploy, dev, stop, claim, inspect, token)
- GET    /capsules/{capsule_id}/logs              — fetch logs
- GET    /capsules/{capsule_id}/db                — fetch database dump
- GET    /capsules/{capsule_id}/inspect            — fetch live inspect metadata
- GET    /cli-status                              — check if lakebed CLI is available
- GET    /jobs                                    — list all jobs across capsules
"""

from __future__ import annotations

import importlib.util
import json
import os
import signal
import socket
import subprocess
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

# --------------------------------------------------------------------------- #
# Registry + tools import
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
    action: str  # deploy, dev, stop, claim, inspect, token
    port: int = 3000
    claim: bool = False
    public_inspect: bool = False
    token_scope: str = "deploy"
    token_name: str = ""


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #

def _validate_capsule_dir(path: str) -> tuple[Path | None, str | None]:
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
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except (ConnectionRefusedError, socket.timeout, OSError):
        return False


def _parse_deploy_result(result: dict) -> dict[str, Any]:
    """Extract structured fields from a deploy result."""
    out: dict[str, Any] = {}
    if result.get("deployId"):
        out["deploy_id"] = result["deployId"]
    if result.get("url"):
        out["hosted_url"] = result["url"]
    if result.get("expiresAt"):
        out["expires_at"] = result["expiresAt"]
    if result.get("claimUrl"):
        out["claim_url"] = result["claimUrl"]
    if result.get("inspect"):
        out["inspect_urls"] = result["inspect"]
    if result.get("limits"):
        out["limits"] = result["limits"]
    if result.get("inspectPolicy"):
        out["inspect_policy"] = result["inspectPolicy"]
    return out


def _parse_inspect_result(result: dict) -> dict[str, Any]:
    """Extract structured fields from an inspect result."""
    out: dict[str, Any] = {}
    if result.get("deployId"):
        out["deploy_id"] = result["deployId"]
    if result.get("endpoints"):
        out["endpoints"] = result["endpoints"]
    if result.get("limits"):
        out["limits"] = result["limits"]
    if result.get("inspectPolicy"):
        out["inspect_policy"] = result["inspectPolicy"]
    if result.get("expiresAt"):
        out["expires_at"] = result["expiresAt"]
    return out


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
    elif action == "stop":
        # Handled separately (process kill, not a CLI command)
        return {"ok": True, "stopped": True}
    elif action == "claim":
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


def _stop_dev_server(capsule: dict) -> dict[str, Any]:
    """Kill the dev server process for a capsule."""
    pid = capsule.get("dev_pid")
    port = capsule.get("dev_port")
    killed = False
    if pid:
        try:
            os.kill(pid, signal.SIGTERM)
            killed = True
        except (ProcessLookupError, PermissionError):
            pass
    # Also try to kill anything on the port
    if port and not killed:
        try:
            result = subprocess.run(
                ["fuser", f"{port}/tcp", "-k"],
                capture_output=True, timeout=5,
            )
            if result.returncode == 0:
                killed = True
        except Exception:
            pass
    return {"ok": killed, "pid": pid, "port": port}


# --------------------------------------------------------------------------- #
# Routes
# --------------------------------------------------------------------------- #

@router.get("/cli-status")
def cli_status():
    if _tools is None:
        return {"available": False, "error": "tools module not loaded"}
    return {"available": _tools._is_available()}


@router.get("/capsules")
def list_capsules():
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    capsules = _registry.list_capsules()
    # Enrich with dev server liveness
    for c in capsules:
        if c.get("status") == "dev running":
            port = c.get("dev_port") or 3000
            if not _check_dev_running(port):
                c["status"] = "stopped"
                _registry.clear_dev_server(c["id"])
    return {"capsules": capsules}


@router.post("/capsules")
def register_capsule(body: CapsuleCreate):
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
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    # Kill dev server if running
    capsule = _registry.get_capsule(capsule_id)
    if capsule and capsule.get("dev_pid"):
        _stop_dev_server(capsule)
    if not _registry.remove_capsule(capsule_id):
        raise HTTPException(status_code=404, detail="Capsule not found")
    return {"ok": True}


@router.get("/capsules/{capsule_id}")
def capsule_detail(capsule_id: int):
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")
    jobs = _registry.list_jobs(capsule_id)
    # Check dev liveness
    if capsule.get("status") == "dev running":
        port = capsule.get("dev_port") or 3000
        if not _check_dev_running(port):
            capsule = _registry.clear_dev_server(capsule_id)
    return {"capsule": capsule, "jobs": jobs}


@router.post("/capsules/{capsule_id}/action")
def trigger_action(capsule_id: int, body: ActionRequest):
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")

    action = body.action

    # Prevent double dev server
    if action == "dev":
        if capsule.get("status") == "dev running" and capsule.get("dev_pid"):
            port = capsule.get("dev_port") or 3000
            if _check_dev_running(port):
                raise HTTPException(status_code=409, detail=f"Dev server already running on port {port}")

    # Handle stop specially
    if action == "stop":
        job = _registry.add_job(capsule_id, "stop")
        stop_result = _stop_dev_server(capsule)
        _registry.clear_dev_server(capsule_id)
        _registry.complete_job(job["id"], status="done" if stop_result.get("ok") else "failed", result=stop_result)
        return {"ok": stop_result.get("ok", False), "job": _registry.list_jobs(capsule_id)[0] if _registry.list_jobs(capsule_id) else None}

    # Create a job record
    job = _registry.add_job(capsule_id, action)

    # Execute the action
    result = _run_tool_action(action, capsule["path"], body)

    # Update job status
    if result.get("ok"):
        _registry.complete_job(job["id"], status="done", result=result)

        # Persist structured metadata from deploy results
        if action in ("deploy", "claim"):
            parsed = _parse_deploy_result(result)
            if parsed:
                _registry.update_capsule(capsule_id, **parsed, status="deployed" if parsed.get("hosted_url") else None)

        # Persist structured metadata from inspect results
        if action == "inspect":
            parsed = _parse_inspect_result(result)
            if parsed:
                _registry.update_capsule(capsule_id, **parsed)

        # Record dev server info
        if action == "dev" and result.get("ok"):
            pid = result.get("pid")
            port = result.get("port") or body.port
            if pid:
                _registry.set_dev_server(capsule_id, pid, port)
    else:
        _registry.complete_job(
            job["id"],
            status="failed",
            error=result.get("error") or result.get("stderr") or "unknown error",
        )

    # Get the updated job (first entry is most recent)
    jobs = _registry.list_jobs(capsule_id)
    return {"ok": result.get("ok", False), "job": jobs[0] if jobs else None, "result": result}


@router.get("/capsules/{capsule_id}/logs")
def get_logs(capsule_id: int, port: int = 3000):
    if _registry is None or _tools is None:
        raise HTTPException(status_code=503, detail="Lakebed registry or tools not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")
    # Use stored dev_port if available
    if capsule.get("dev_port"):
        port = capsule["dev_port"]
    result_json = _tools.lakebed_logs({"capsule_dir": capsule["path"], "port": port})
    raw = json.loads(result_json) if result_json else {"ok": False, "error": "no output"}
    # Parse the output field if it's a JSON string
    if raw.get("ok") and isinstance(raw.get("output"), str):
        try:
            raw["entries"] = json.loads(raw["output"])
            del raw["output"]
        except Exception:
            pass
    return raw


@router.get("/capsules/{capsule_id}/db")
def get_database(capsule_id: int, port: int = 3000, action: str = "list"):
    if _registry is None or _tools is None:
        raise HTTPException(status_code=503, detail="Lakebed registry or tools not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")
    if capsule.get("dev_port"):
        port = capsule["dev_port"]
    result_json = _tools.lakebed_db({
        "capsule_dir": capsule["path"],
        "action": action,
        "port": port,
    })
    raw = json.loads(result_json) if result_json else {"ok": False, "error": "no output"}
    # Parse the output field if it's a JSON string
    if raw.get("ok") and isinstance(raw.get("output"), str):
        try:
            raw["tables"] = json.loads(raw["output"])
            del raw["output"]
        except Exception:
            pass
    return raw


@router.get("/capsules/{capsule_id}/inspect")
def inspect_capsule(capsule_id: int):
    """Run lakebed_inspect and return structured metadata."""
    if _registry is None or _tools is None:
        raise HTTPException(status_code=503, detail="Lakebed registry or tools not available")
    capsule = _registry.get_capsule(capsule_id)
    if not capsule:
        raise HTTPException(status_code=404, detail="Capsule not found")
    result_json = _tools.lakebed_inspect({"capsule_dir": capsule["path"]})
    raw = json.loads(result_json) if result_json else {"ok": False, "error": "no output"}
    # Persist to DB
    if raw.get("ok"):
        parsed = _parse_inspect_result(raw)
        if parsed:
            _registry.update_capsule(capsule_id, **parsed)
    return raw


@router.get("/jobs")
def list_all_jobs():
    if _registry is None:
        raise HTTPException(status_code=503, detail="Lakebed registry not available")
    return {"jobs": _registry.list_jobs()}
