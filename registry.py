"""SQLite-backed registry of Lakebed capsules.

Each registered capsule has a name, local directory path, and metadata
populated by deploy/inspect actions. The DB lives at
``<hermes_home>/lakebed.db`` and is shared between the dashboard plugin
(which owns capsule CRUD via ``plugin_api.py`` routes) and the agent plugin
(which reads to resolve capsules).

Schema is intentionally tiny — one row per capsule. Deploy history is
stored as a separate table of job records.
"""

from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from hermes_constants import get_hermes_home


def db_path() -> Path:
    """Absolute path to the Lakebed registry DB for the active Hermes home."""
    return get_hermes_home() / "lakebed.db"


def _connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=10000")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS lakebed_capsules (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            name            TEXT NOT NULL,
            path            TEXT NOT NULL UNIQUE,
            deploy_id       TEXT,
            hosted_url      TEXT,
            expires_at      TEXT,
            claim_url       TEXT,
            inspect_urls    TEXT,
            limits          TEXT,
            endpoints       TEXT,
            inspect_policy  TEXT,
            last_deploy     REAL,
            status          TEXT NOT NULL DEFAULT 'registered',
            dev_port        INTEGER,
            dev_pid         INTEGER,
            created_at      REAL NOT NULL
        )
        """
    )
    # Migrate: add columns if they don't exist (for existing DBs)
    _migrate(conn)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS lakebed_jobs (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            capsule_id  INTEGER NOT NULL,
            action      TEXT NOT NULL,
            status      TEXT NOT NULL DEFAULT 'pending',
            result      TEXT,
            error       TEXT,
            created_at  REAL NOT NULL,
            completed_at REAL,
            FOREIGN KEY (capsule_id) REFERENCES lakebed_capsules(id) ON DELETE CASCADE
        )
        """
    )
    return conn


def _migrate(conn: sqlite3.Connection) -> None:
    """Add columns that may not exist in older DB versions."""
    existing = {row[1] for row in conn.execute("PRAGMA table_info(lakebed_capsules)").fetchall()}
    additions = {
        "expires_at": "TEXT",
        "claim_url": "TEXT",
        "inspect_urls": "TEXT",
        "limits": "TEXT",
        "endpoints": "TEXT",
        "inspect_policy": "TEXT",
        "dev_port": "INTEGER",
        "dev_pid": "INTEGER",
    }
    for col, coltype in additions.items():
        if col not in existing:
            conn.execute(f"ALTER TABLE lakebed_capsules ADD COLUMN {col} {coltype}")


# --------------------------------------------------------------------------- #
# Capsule CRUD
# --------------------------------------------------------------------------- #

def list_capsules() -> list[dict[str, Any]]:
    """Return all registered capsules."""
    conn = _connect()
    try:
        rows = conn.execute(
            "SELECT * FROM lakebed_capsules ORDER BY created_at DESC"
        ).fetchall()
        return [_decode_capsule(r) for r in rows]
    finally:
        conn.close()


def get_capsule(capsule_id: int) -> Optional[dict[str, Any]]:
    """Return a single capsule by ID."""
    conn = _connect()
    try:
        row = conn.execute(
            "SELECT * FROM lakebed_capsules WHERE id = ?", (capsule_id,)
        ).fetchone()
        return _decode_capsule(row) if row else None
    finally:
        conn.close()


def add_capsule(name: str, path: str) -> dict[str, Any]:
    """Register a new capsule. Raises ValueError if path already registered."""
    conn = _connect()
    try:
        existing = conn.execute(
            "SELECT id FROM lakebed_capsules WHERE path = ?", (path,)
        ).fetchone()
        if existing:
            raise ValueError(f"capsule already registered with path: {path}")
        now = time.time()
        cur = conn.execute(
            "INSERT INTO lakebed_capsules (name, path, status, created_at) VALUES (?, ?, 'registered', ?)",
            (name, path, now),
        )
        conn.commit()
        return get_capsule(cur.lastrowid)  # type: ignore
    finally:
        conn.close()


def remove_capsule(capsule_id: int) -> bool:
    """Remove a capsule from the registry. Returns True if found and deleted."""
    conn = _connect()
    try:
        cur = conn.execute(
            "DELETE FROM lakebed_capsules WHERE id = ?", (capsule_id,)
        )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def update_capsule(
    capsule_id: int,
    *,
    deploy_id: Optional[str] = None,
    hosted_url: Optional[str] = None,
    expires_at: Optional[str] = None,
    claim_url: Optional[str] = None,
    inspect_urls: Optional[dict] = None,
    limits: Optional[dict] = None,
    endpoints: Optional[list] = None,
    inspect_policy: Optional[str] = None,
    status: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    """Update capsule metadata after a deploy or inspect."""
    conn = _connect()
    try:
        capsule = get_capsule(capsule_id)
        if not capsule:
            return None
        fields: list[str] = []
        values: list[Any] = []
        if deploy_id is not None:
            fields.append("deploy_id = ?")
            values.append(deploy_id)
        if hosted_url is not None:
            fields.append("hosted_url = ?")
            values.append(hosted_url)
        if expires_at is not None:
            fields.append("expires_at = ?")
            values.append(expires_at)
        if claim_url is not None:
            fields.append("claim_url = ?")
            values.append(claim_url)
        if inspect_urls is not None:
            fields.append("inspect_urls = ?")
            values.append(json.dumps(inspect_urls))
        if limits is not None:
            fields.append("limits = ?")
            values.append(json.dumps(limits))
        if endpoints is not None:
            fields.append("endpoints = ?")
            values.append(json.dumps(endpoints))
        if inspect_policy is not None:
            fields.append("inspect_policy = ?")
            values.append(inspect_policy)
        if status is not None:
            fields.append("status = ?")
            values.append(status)
        if deploy_id is not None or hosted_url is not None:
            fields.append("last_deploy = ?")
            values.append(time.time())
        if not fields:
            return capsule
        values.append(capsule_id)
        conn.execute(
            f"UPDATE lakebed_capsules SET {', '.join(fields)} WHERE id = ?",
            values,
        )
        conn.commit()
        return get_capsule(capsule_id)
    finally:
        conn.close()


def set_dev_server(capsule_id: int, pid: int, port: int) -> Optional[dict[str, Any]]:
    """Record that a dev server is running for this capsule."""
    conn = _connect()
    try:
        conn.execute(
            "UPDATE lakebed_capsules SET dev_pid = ?, dev_port = ?, status = 'dev running' WHERE id = ?",
            (pid, port, capsule_id),
        )
        conn.commit()
        return get_capsule(capsule_id)
    finally:
        conn.close()


def clear_dev_server(capsule_id: int) -> Optional[dict[str, Any]]:
    """Mark dev server as stopped."""
    conn = _connect()
    try:
        conn.execute(
            "UPDATE lakebed_capsules SET dev_pid = NULL, dev_port = NULL, status = 'stopped' WHERE id = ?",
            (capsule_id,),
        )
        conn.commit()
        return get_capsule(capsule_id)
    finally:
        conn.close()


def _decode_capsule(row: sqlite3.Row) -> dict[str, Any]:
    """Decode JSON fields in a capsule row."""
    c = dict(row)
    for field in ("inspect_urls", "limits", "endpoints"):
        raw = c.get(field)
        if raw and isinstance(raw, str):
            try:
                c[field] = json.loads(raw)
            except Exception:
                pass
    return c


# --------------------------------------------------------------------------- #
# Job records
# --------------------------------------------------------------------------- #

def add_job(capsule_id: int, action: str) -> dict[str, Any]:
    """Create a job record for a capsule action."""
    conn = _connect()
    try:
        now = time.time()
        cur = conn.execute(
            "INSERT INTO lakebed_jobs (capsule_id, action, status, created_at) VALUES (?, ?, 'pending', ?)",
            (capsule_id, action, now),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM lakebed_jobs WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
        return dict(row)
    finally:
        conn.close()


def list_jobs(capsule_id: Optional[int] = None) -> list[dict[str, Any]]:
    """List jobs, optionally filtered by capsule."""
    conn = _connect()
    try:
        if capsule_id is not None:
            rows = conn.execute(
                "SELECT * FROM lakebed_jobs WHERE capsule_id = ? ORDER BY created_at DESC",
                (capsule_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM lakebed_jobs ORDER BY created_at DESC"
            ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def complete_job(
    job_id: int,
    *,
    status: str,
    result: Optional[dict] = None,
    error: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    """Mark a job as done or failed."""
    conn = _connect()
    try:
        conn.execute(
            "UPDATE lakebed_jobs SET status = ?, result = ?, error = ?, completed_at = ? WHERE id = ?",
            (
                status,
                json.dumps(result) if result else None,
                error,
                time.time(),
                job_id,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM lakebed_jobs WHERE id = ?", (job_id,)
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()
