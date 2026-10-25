"""Text normalisation shared by the resume and job-description extractors."""

import re
import unicodedata

_BULLETS = re.compile(r"^[ \t]*[•●▪■◆►▶✓✔\-\*–—·o][ \t]+", re.MULTILINE)
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_INLINE_WS = re.compile(r"[ \t ]+")
_MANY_NEWLINES = re.compile(r"\n{3,}")


class TextCleaner:
    """Normalises raw extracted text while keeping line structure intact.

    Line breaks are preserved on purpose: the segmenter and JD parser rely on
    them to detect section headers.
    """

    def clean(self, text: str, lowercase: bool = False) -> str:
        if not text:
            return ""
        text = unicodedata.normalize("NFKC", str(text))
        text = text.replace("\r\n", "\n").replace("\r", "\n")
        text = _CONTROL.sub(" ", text)
        text = _BULLETS.sub("- ", text)
        lines = [_INLINE_WS.sub(" ", line).strip() for line in text.split("\n")]
        text = _MANY_NEWLINES.sub("\n\n", "\n".join(lines)).strip()
        return text.lower() if lowercase else text
