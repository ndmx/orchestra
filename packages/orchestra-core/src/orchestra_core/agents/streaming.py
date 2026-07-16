"""
Incremental JSON-envelope stream parser.

Agents answer in a JSON envelope ({"thinking": ..., "content": ..., "signal": ...}),
which used to force full buffering before anything reached the user (then a fake
word-by-word replay). This parser extracts the `thinking` and `content` string values
*while the envelope is still streaming*, so content reaches clients at real provider
speed. The full buffer is still parsed at the end for authoritative metadata.

Known limitations (accepted): malformed JSON (an unescaped quote inside `thinking`)
or duplicate `content` keys can stream transiently-wrong text. Both self-correct at
turn end — clients replace displayed text with the authoritative `full_content`
carried by the done event.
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
        self._pending_high_surrogate: str = ""

    # Key searches rescan the buffer per feed (O(n^2/chunk) if keys never appear,
    # e.g. non-envelope prose). Envelopes put keys in the first few KB, so give
    # up live extraction past this bound; the final full-buffer parse recovers.
    SEARCH_CAP = 16384

    def feed(self, chunk: str) -> list[tuple[str, str]]:
        events: list[tuple[str, str]] = []
        self.raw += chunk

        searching = (not self.thinking_emitted) or (not self._content_seen)
        if searching and len(self.raw) > self.SEARCH_CAP:
            self.thinking_emitted = True     # stop both searches
            if not self._content_seen:
                self._content_seen = True
                self.content_done = True     # nothing streamed; done event carries it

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
                    self._flush_surrogate(out)
                    out.append(_ESCAPES.get(buf[1], buf[1]))
                    buf = ""
                elif buf.startswith("\\u") and len(buf) == 6:
                    self._emit_unicode(out, buf)
                    buf = ""
                i += 1
                continue
            if ch == "\\":
                buf = "\\"
                i += 1
                continue
            self._flush_surrogate(out)
            if ch == '"':
                self.content_done = True
                i += 1
                break
            out.append(ch)
            i += 1

        self._decode_pos = i
        self._escape_buf = buf
        return "".join(out)

    def _emit_unicode(self, out: list[str], buf: str) -> None:
        """Decode a complete \\uXXXX escape, pairing UTF-16 surrogates.

        Lone surrogates are invalid UTF-8 and crash WebSocket JSON encoding, so a
        high surrogate is held until its low partner arrives (possibly in a later
        chunk); an unpaired one degrades to U+FFFD.
        """
        try:
            code = int(buf[2:], 16)
        except ValueError:
            self._flush_surrogate(out)
            out.append(buf)
            return

        if 0xD800 <= code <= 0xDBFF:            # high surrogate: hold for partner
            self._flush_surrogate(out)
            self._pending_high_surrogate = buf
            return
        if 0xDC00 <= code <= 0xDFFF:            # low surrogate
            if self._pending_high_surrogate:
                high = int(self._pending_high_surrogate[2:], 16)
                out.append(chr(0x10000 + ((high - 0xD800) << 10) + (code - 0xDC00)))
                self._pending_high_surrogate = ""
            else:
                out.append("�")
            return
        self._flush_surrogate(out)
        out.append(chr(code))

    def _flush_surrogate(self, out: list[str]) -> None:
        """An unpaired high surrogate can't be emitted as-is; degrade to U+FFFD."""
        if self._pending_high_surrogate:
            out.append("�")
            self._pending_high_surrogate = ""
