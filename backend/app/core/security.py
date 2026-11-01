import re

MAX_DISPLAY_NAME = 120
FALLBACK_NAME = "dataset"

_ALLOWED = re.compile(r"[^A-Za-z0-9._ -]+")
_SPACES = re.compile(r"\s+")

SECURITY_HEADERS: dict[str, str] = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}

API_CSP = "default-src 'none'; frame-ancestors 'none'"
DOCS_CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'"
)


# --- File names ---
def sanitize_filename(name: str) -> str:
    base = name.replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = _SPACES.sub(" ", _ALLOWED.sub("", base)).strip(" .-")
    cleaned = cleaned.lstrip(".")
    return cleaned[:MAX_DISPLAY_NAME] or FALLBACK_NAME


def sanitize_stem(name: str) -> str:
    cleaned = sanitize_filename(name)
    stem = cleaned.rsplit(".", 1)[0] if "." in cleaned else cleaned
    stem = stem.strip(" .-")
    return stem[:MAX_DISPLAY_NAME] or FALLBACK_NAME


def artifact_filenames(output_name: str) -> tuple[str, str, str]:
    stem = sanitize_stem(output_name)
    return f"{stem}.pguard", f"{stem}.key", f"{stem}.audit.json"
