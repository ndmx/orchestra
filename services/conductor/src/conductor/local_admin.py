"""Restrict desktop administration to the same-origin loopback interface."""

from ipaddress import ip_address
from urllib.parse import urlsplit

from fastapi import HTTPException
from starlette.requests import HTTPConnection


def _is_loopback(host: str) -> bool:
    if host.lower() == "localhost":
        return True
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


def require_local_admin(request: HTTPConnection) -> None:
    origin = request.headers.get("origin")
    scheme = {"ws": "http", "wss": "https"}.get(request.url.scheme, request.url.scheme)
    expected_origin = f"{scheme}://{request.url.netloc}"
    if (
        request.client is None
        or not _is_loopback(request.client.host)
        or not _is_loopback(urlsplit(expected_origin).hostname or "")
        or (origin is not None and origin != expected_origin)
    ):
        raise HTTPException(status_code=403, detail="Open Orchestra on the host computer to manage it.")
