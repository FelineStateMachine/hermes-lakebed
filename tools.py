"""Lakebed Hermes tool handlers.

Each handler wraps a Lakebed CLI command, returns JSON strings, and never raises.
Follows the same pattern as the openspec plugin's tools.py.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any


MAX_OUTPUT_CHARS = 50_000


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #

def _lakebed_bin() -> str | None:
    """Locate the lakebed CLI. Returns the binary path or None."""
    configured = os.getenv("LAKEBED_BIN", "").strip()
    candidates = [
        configured,
        shutil.which("lakebed") or "",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists() and os.access(candidate, os.X_OK):
            return candidate
    # Fall back to npx
    npx = shutil.which("npx")
    if npx:
        return npx
    return None


def _is_available() -> bool:
    """Check if the lakebed CLI is available."""
    exe = _lakebed_bin()
    if not exe:
        return False
    try:
        cmd = [exe]
        if exe.endswith("npx"):
            cmd.append("lakebed")
        cmd.append("--version")
        subprocess.run(cmd, capture_output=True, timeout=15)
        return True
    except Exception:
        return False


def _resolve_dir(value: Any) -> tuple[Path | None, str | None]:
    """Resolve a directory argument to an absolute Path."""
    raw = str(value or "").strip()
    if not raw:
        return Path.cwd(), None
    p = Path(raw).expanduser()
    if not p.is_absolute():
        p = (Path.cwd() / p).resolve()
    if not p.exists() or not p.is_dir():
        return None, f"directory does not exist or is not a directory: {p}"
    return p, None


def _json_or_text(text: str) -> Any:
    stripped = text.strip()
    if not stripped:
        return ""
    try:
        return json.loads(stripped)
    except Exception:
        return stripped


def _run(
    args: list[str],
    workdir: Path | None = None,
    timeout: int = 120,
    env_overrides: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Run a lakebed CLI command and return a result dict."""
    exe = _lakebed_bin()
    if not exe:
        return {
            "ok": False,
            "error": "Lakebed CLI not found. Install Lakebed or set LAKEBED_BIN.",
        }

    cmd = [exe]
    if exe.endswith("npx"):
        cmd.append("lakebed")
    cmd.extend(args)

    env = os.environ.copy()
    env.setdefault("NO_COLOR", "1")
    if env_overrides:
        env.update(env_overrides)

    try:
        proc = subprocess.run(
            cmd,
            cwd=str(workdir) if workdir else None,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"command timed out after {timeout}s", "cmd": " ".join(cmd)}
    except Exception as e:
        return {"ok": False, "error": f"command failed: {e}", "cmd": " ".join(cmd)}

    stdout = proc.stdout or ""
    stderr = proc.stderr or ""

    result: dict[str, Any] = {
        "ok": proc.returncode == 0,
        "exit_code": proc.returncode,
        "cmd": " ".join(cmd),
    }

    # Try to parse JSON output
    parsed = _json_or_text(stdout)
    if isinstance(parsed, dict):
        result.update(parsed)
    else:
        result["output"] = stdout[:MAX_OUTPUT_CHARS]

    if stderr and proc.returncode != 0:
        result["stderr"] = stderr[:MAX_OUTPUT_CHARS]
    elif stderr:
        result["stderr"] = stderr[:2000]

    return result


def _run_background(
    args: list[str],
    workdir: Path | None = None,
    port: int | None = None,
) -> dict[str, Any]:
    """Start a lakebed command as a background process. Returns process info."""
    exe = _lakebed_bin()
    if not exe:
        return {
            "ok": False,
            "error": "Lakebed CLI not found. Install Lakebed or set LAKEBED_BIN.",
        }

    cmd = [exe]
    if exe.endswith("npx"):
        cmd.append("lakebed")
    cmd.extend(args)

    env = os.environ.copy()
    env.setdefault("NO_COLOR", "1")

    try:
        proc = subprocess.Popen(
            cmd,
            cwd=str(workdir) if workdir else None,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
            start_new_session=True,
        )
    except Exception as e:
        return {"ok": False, "error": f"failed to start process: {e}"}

    return {
        "ok": True,
        "pid": proc.pid,
        "cmd": " ".join(cmd),
        "port": port,
    }


def _wait_for_server(port: int, timeout: int = 30) -> bool:
    """Poll until the dev server responds on the given port."""
    import socket
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=1):
                return True
        except (ConnectionRefusedError, socket.timeout, OSError):
            time.sleep(0.5)
    return False


# --------------------------------------------------------------------------- #
# Tool handlers
# --------------------------------------------------------------------------- #

def lakebed_create(args: dict, **kwargs) -> str:
    """Scaffold a new Lakebed capsule."""
    del kwargs

    name = str(args.get("name", "")).strip()
    if not name:
        return json.dumps({"ok": False, "error": "name is required"})

    template = str(args.get("template", "todo")).strip() or "todo"
    parent_dir, err = _resolve_dir(args.get("parent_dir"))
    if err:
        return json.dumps({"ok": False, "error": err})

    result = _run(
        ["new", name, "--template", template],
        workdir=parent_dir,
        timeout=60,
    )

    if result.get("ok"):
        capsule_path = parent_dir / name
        result["capsule_dir"] = str(capsule_path)
        result["template"] = template
        # List the created files
        if capsule_path.exists():
            files = []
            for child in sorted(capsule_path.rglob("*")):
                if child.is_file() and ".git" not in child.parts:
                    files.append(str(child.relative_to(capsule_path)))
            result["files"] = files

    return json.dumps(result)


def lakebed_dev(args: dict, **kwargs) -> str:
    """Start the local dev server for a capsule."""
    del kwargs

    capsule_dir, err = _resolve_dir(args.get("capsule_dir"))
    if err:
        return json.dumps({"ok": False, "error": err})

    port = int(args.get("port", 3000))

    result = _run_background(
        ["dev", "--port", str(port)],
        workdir=capsule_dir,
        port=port,
    )

    if result.get("ok"):
        result["url"] = f"http://localhost:{port}"
        result["message"] = "Dev server starting. Database is in-memory and resets on restart."
        # Wait for server to be ready
        if _wait_for_server(port, timeout=20):
            result["status"] = "ready"
        else:
            result["status"] = "starting"
            result["note"] = "Server may still be starting. Check with lakebed_logs."

    return json.dumps(result)


def lakebed_db(args: dict, **kwargs) -> str:
    """Inspect the database of a running capsule."""
    del kwargs

    capsule_dir, err = _resolve_dir(args.get("capsule_dir"))
    if err:
        return json.dumps({"ok": False, "error": err})

    action = str(args.get("action", "list")).strip()
    port = int(args.get("port", 3000))

    if action not in ("list", "dump"):
        return json.dumps({"ok": False, "error": f"invalid action: {action}. Use 'list' or 'dump'."})

    result = _run(
        ["db", action, "--port", str(port)],
        workdir=capsule_dir,
        timeout=15,
    )

    return json.dumps(result)


def lakebed_logs(args: dict, **kwargs) -> str:
    """Fetch structured runtime logs."""
    del kwargs

    capsule_dir, err = _resolve_dir(args.get("capsule_dir"))
    if err:
        return json.dumps({"ok": False, "error": err})

    port = int(args.get("port", 3000))

    result = _run(
        ["logs", "--port", str(port)],
        workdir=capsule_dir,
        timeout=15,
    )

    return json.dumps(result)


def lakebed_deploy(args: dict, **kwargs) -> str:
    """Deploy a capsule to the hosted runtime."""
    del kwargs

    capsule_dir, err = _resolve_dir(args.get("capsule_dir"))
    if err:
        return json.dumps({"ok": False, "error": err})

    claim = bool(args.get("claim", False))
    public_inspect = bool(args.get("public_inspect", False))
    api_url = str(args.get("api_url", "")).strip()

    deploy_args = ["deploy", "--json"]
    if public_inspect:
        deploy_args.append("--public-inspect")
    if api_url:
        deploy_args.extend(["--api", api_url])

    env_overrides: dict[str, str] | None = None
    if api_url:
        env_overrides = {"LAKEBED_TOKEN_API": api_url}

    # Claim first if requested
    if claim:
        claim_result = _run(["claim"], workdir=capsule_dir, timeout=30, env_overrides=env_overrides)
        if not claim_result.get("ok"):
            return json.dumps({
                "ok": False,
                "error": "claim failed",
                "claim_result": claim_result,
            })

    result = _run(deploy_args, workdir=capsule_dir, timeout=120, env_overrides=env_overrides)

    return json.dumps(result)


def lakebed_inspect(args: dict, **kwargs) -> str:
    """Retrieve hosted deploy metadata."""
    del kwargs

    capsule_dir, err = _resolve_dir(args.get("capsule_dir"))
    if err:
        return json.dumps({"ok": False, "error": err})

    # Try to read deploy ID from .lakebed/deploy.json or lakebed.json
    deploy_id = None
    deploy_json = capsule_dir / ".lakebed" / "deploy.json"
    lakebed_json = capsule_dir / "lakebed.json"
    for json_path in (deploy_json, lakebed_json):
        if json_path.exists():
            try:
                import json as _json
                data = _json.loads(json_path.read_text())
                deploy_id = data.get("deployId")
                if deploy_id:
                    break
            except Exception:
                pass

    if not deploy_id:
        return json.dumps({
            "ok": False,
            "error": "No deploy ID found. Deploy or claim first (looking for .lakebed/deploy.json or lakebed.json).",
        })

    result = _run(
        ["inspect", deploy_id, "--json"],
        workdir=capsule_dir,
        timeout=15,
    )

    return json.dumps(result)


def lakebed_token(args: dict, **kwargs) -> str:
    """Create a Lakebed token for CI or automation."""
    del kwargs

    capsule_dir, err = _resolve_dir(args.get("capsule_dir"))
    if err:
        return json.dumps({"ok": False, "error": err})

    scope = str(args.get("scope", "deploy")).strip()
    name = str(args.get("name", "")).strip()

    if not name:
        return json.dumps({"ok": False, "error": "name is required"})
    if scope not in ("deploy", "personal"):
        return json.dumps({"ok": False, "error": f"invalid scope: {scope}. Use 'deploy' or 'personal'."})

    token_args = ["token", "create", "--name", name]
    if scope == "personal":
        token_args.append("--personal")

    result = _run(token_args, workdir=capsule_dir, timeout=15)

    # Mark token as sensitive in the result
    if result.get("ok") and "token" in result:
        result["warning"] = "Token shown once. Store it securely."

    return json.dumps(result)
