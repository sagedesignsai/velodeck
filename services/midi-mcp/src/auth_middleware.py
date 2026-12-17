"""Bearer token authentication middleware for FastMCP streamable-http."""

from __future__ import annotations

import os
from typing import Any

from fastmcp.server.middleware import Middleware, MiddlewareContext


class TokenAuthMiddleware(Middleware):
    """Validates internal Bearer token when MIDI_MCP_AUTH_TOKEN is configured."""

    async def on_request(self, context: MiddlewareContext, call_next: Any) -> Any:
        expected = os.getenv("MIDI_MCP_AUTH_TOKEN")
        if not expected:
            return await call_next(context)

        try:
            fastmcp_ctx = context.fastmcp_context
            request = fastmcp_ctx.request_context.request
            auth_header = request.headers.get("Authorization")
            if not auth_header or auth_header != f"Bearer {expected}":
                raise PermissionError("Unauthorized: Invalid or missing MCP bearer token")
        except AttributeError as exc:
            raise PermissionError("Unauthorized: Missing HTTP request context") from exc

        return await call_next(context)
