"""Private loopback backend for one MusicDock window. No fixed port or shared login data."""
from __future__ import annotations

import base64
import os
from pathlib import Path
import secrets
import socket
import sys
import threading

import uvicorn
from fastapi import Request
from fastapi.responses import PlainTextResponse
from mutagen import File
from musicdock.cover import cover_extension, cover_mime
from musicdock.tagging import read_cover, read_lyrics

from musicdock.api import create_app


def read_file_tags(path: Path) -> dict[str, str]:
    """Read tags from a local file chosen by the desktop user. Do not import it."""
    if path.suffix.lower() not in {".mp3", ".m4a", ".flac", ".wav", ".ogg", ".opus", ".aac", ".aiff"}:
        return {}
    if not path.is_file():
        return {}
    try:
        audio = File(path, easy=True)
        if audio is None:
            return {}
        tags = audio.tags or {}
        result = {}
        for field, key in (("title", "title"), ("album", "album"), ("artist_text", "artist")):
            values = tags.get(key)
            if values:
                result[field] = " / ".join(map(str, values))[:500]
        result["lrc"] = read_lyrics(path)[:500000]
        cover = read_cover(path)
        ext = cover_extension(cover)
        if ext and len(cover) <= 6 * 1024 * 1024:
            result["art"] = f"data:{cover_mime(ext)};base64," + base64.b64encode(cover).decode("ascii")
        return result
    except Exception:
        return {}


def run() -> None:
    key = os.environ.pop("MUSICDOCK_SESSION").encode()
    app = create_app()

    @app.post("/desktop/file-tags", include_in_schema=False)
    async def file_tags(request: Request):
        # This extra header is available only in the main process, never the renderer.
        if not secrets.compare_digest(request.headers.get("x-picked-file", "").encode(), key):
            return PlainTextResponse("Forbidden", status_code=403)
        import asyncio
        filename = (await request.body()).decode("utf-8")
        return await asyncio.to_thread(read_file_tags, Path(filename))

    async def private(scope, receive, send):
        if scope["type"] == "http":
            supplied = dict(scope["headers"]).get(b"x-musicdock-session", b"")
            if not secrets.compare_digest(key, supplied):
                return await PlainTextResponse("Forbidden", status_code=403)(scope, receive, send)
        await app(scope, receive, send)

    with socket.socket() as listener:
        # A stable origin retains playback preferences. Fall back if the address is occupied.
        try:
            listener.bind(("127.0.0.1", 18765))
        except OSError:
            listener.bind(("127.0.0.1", 0))
        config = uvicorn.Config(private, access_log=False, log_level="warning",
                                ws="none", timeout_graceful_shutdown=3)
        server = uvicorn.Server(config)

        def watch_parent():
            # Closing the parent's pipe also shuts down the helper after a crash.
            sys.stdin.buffer.read(1)
            server.should_exit = True

        threading.Thread(target=watch_parent, daemon=True).start()
        print(f"READY {listener.getsockname()[1]}", flush=True)
        server.run(sockets=[listener])


if __name__ == "__main__":
    run()
