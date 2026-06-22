"""hermes-lakebed plugin — registration.

Wires tool schemas to handlers and registers the bundled skill.
"""

from __future__ import annotations

import logging
from pathlib import Path

from . import schemas, tools

logger = logging.getLogger(__name__)

_PLUGIN_DIR = Path(__file__).parent


def register(ctx):
    """Wire schemas to handlers and register bundled skill."""

    # --- Tools --- #
    ctx.register_tool(
        name="lakebed_create",
        toolset="lakebed",
        schema=schemas.LAKEBED_CREATE,
        handler=tools.lakebed_create,
        check_fn=tools._is_available,
    )
    ctx.register_tool(
        name="lakebed_dev",
        toolset="lakebed",
        schema=schemas.LAKEBED_DEV,
        handler=tools.lakebed_dev,
        check_fn=tools._is_available,
    )
    ctx.register_tool(
        name="lakebed_db",
        toolset="lakebed",
        schema=schemas.LAKEBED_DB,
        handler=tools.lakebed_db,
        check_fn=tools._is_available,
    )
    ctx.register_tool(
        name="lakebed_logs",
        toolset="lakebed",
        schema=schemas.LAKEBED_LOGS,
        handler=tools.lakebed_logs,
        check_fn=tools._is_available,
    )
    ctx.register_tool(
        name="lakebed_deploy",
        toolset="lakebed",
        schema=schemas.LAKEBED_DEPLOY,
        handler=tools.lakebed_deploy,
        check_fn=tools._is_available,
    )
    ctx.register_tool(
        name="lakebed_inspect",
        toolset="lakebed",
        schema=schemas.LAKEBED_INSPECT,
        handler=tools.lakebed_inspect,
        check_fn=tools._is_available,
    )
    ctx.register_tool(
        name="lakebed_token",
        toolset="lakebed",
        schema=schemas.LAKEBED_TOKEN,
        handler=tools.lakebed_token,
        check_fn=tools._is_available,
    )

    # --- Skill --- #
    skills_dir = _PLUGIN_DIR / "skills"
    for child in sorted(skills_dir.iterdir()) if skills_dir.is_dir() else []:
        skill_md = child / "SKILL.md"
        if child.is_dir() and skill_md.exists():
            ctx.register_skill(child.name, skill_md)
            logger.info("Registered skill: %s", child.name)

    logger.info("hermes-lakebed plugin registered (7 tools)")
