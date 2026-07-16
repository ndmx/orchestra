"""
Incremental JSON-envelope stream parser.

Agents answer in a JSON envelope ({"thinking": ..., "content": ..., "signal": ...}),
which used to force full buffering before anything reached the user (then a fake
word-by-word replay). This parser extracts the `thinking` and `content` string values
*while the envelope is still streaming*, so content reaches clients at real provider
speed. The full buffer is still parsed at the end for authoritative metadata.
"""

import re

_ESCAPES = {
    "n": "\n", "t": "\t", "r": "\r", '"': '"', "\\": "\\", "/": "/",
    "b": "\b", "f": "\f",
}

_THINKING_RE = re.compile(r'"thinking"\s*:\s*"((?:[^"\\]|\\.)*)"', re.DOTALL)
_CONTENT_START_RE = re.compile(r'"content"\s*:\s*"')


def _decode_complete(value: str) -> str:
    """Decode a complete JSON string body (no surrounding quotes)."""
    try:
        import json
        return json.loads(f'"{value}"')
    except Exception:
        return value


class EnvelopeStreamParser:
    """Feed provider chunks; get ("thinking", text) / ("content", delta) events."""

    def __init__(self):
        self.raw = ""
        self.content_emitted = ""
        self.thinking_emitted = False
        self.content_done = False
        self._content_seen = False
        self._decode_pos = 0
        self._escape_buf = ""

    def feed(self, chunk: str) -> list[tuple[str, str]]:
        events: list[tuple[str, str]] = []
        self.raw += chunk

        if not self.thinking_emitted:
            m = _THINKING_RE.search(self.raw)
            if m:
                self.thinking_emitted = True
                events.append(("thinking", _decode_complete(m.group(1))))

        if not self._content_seen:
            m = _CONTENT_START_RE.search(self.raw)
            if m:
                self._content_seen = True
                self._decode_pos = m.end()

        if self._content_seen and not self.content_done:
            delta = self._decode_incremental()
            if delta:
                self.content_emitted += delta
                events.append(("content", delta))

        return events

    def _decode_incremental(self) -> str:
        out: list[str] = []
        i = self._decode_pos
        raw = self.raw
        buf = self._escape_buf

        while i < len(raw):
            ch = raw[i]
            if buf:
                buf += ch
                if len(buf) == 2 and buf[1] != "u":
                    out.append(_ESCAPES.get(buf[1], buf[1]))
                    buf = ""
                elif buf.startswith("\\u") and len(buf) == 6:
                    try:
                        out.append(chr(int(buf[2:], 16)))
                    except ValueError:
                        out.append(buf)
                    buf = ""
                i += 1
                continue
            if ch == "\\":
                buf = "\\"
                i += 1
                continue
            if ch == '"':
                self.content_done = True
                i += 1
                break
            out.append(ch)
            i += 1

        self._decode_pos = i
        self._escape_buf = buf
        return "".join(out)
