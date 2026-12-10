import json
from datetime import datetime

from app.domain.entities import UploadedFile
from app.domain.enums import FileFormat, OutputKind
from app.infrastructure.storage.layout import (
    StorageLayout,
    is_valid_id,
    read_if_exists,
    write_atomic,
)

OUTPUT_SUFFIX: dict[OutputKind, str] = {
    OutputKind.PROTECTED: ".protected",
    OutputKind.AUDIT: ".audit.json",
    OutputKind.DECRYPTED: ".decrypted",
}


# --- Metadata mapping ---
def _encode_meta(meta: UploadedFile) -> bytes:
    payload = {
        "file_id": meta.file_id,
        "display_name": meta.display_name,
        "size_bytes": meta.size_bytes,
        "file_format": meta.file_format.value,
        "created_at": meta.created_at.isoformat(),
        "expires_at": meta.expires_at.isoformat(),
        "expired": meta.expired,
    }
    return json.dumps(payload).encode("utf-8")


def _decode_meta(raw: bytes) -> UploadedFile:
    payload = json.loads(raw)
    return UploadedFile(
        file_id=payload["file_id"],
        display_name=payload["display_name"],
        size_bytes=payload["size_bytes"],
        file_format=FileFormat(payload["file_format"]),
        created_at=datetime.fromisoformat(payload["created_at"]),
        expires_at=datetime.fromisoformat(payload["expires_at"]),
        expired=payload["expired"],
    )


class LocalFileRepository:
    def __init__(self, layout: StorageLayout) -> None:
        self._layout = layout

    # --- Uploads ---
    def save_upload(self, meta: UploadedFile, data: bytes) -> None:
        write_atomic(self._layout.uploads / f"{meta.file_id}.bin", data)
        write_atomic(self._layout.uploads / f"{meta.file_id}.json", _encode_meta(meta))

    def get_upload(self, file_id: str) -> UploadedFile | None:
        if not is_valid_id(file_id):
            return None
        raw = read_if_exists(self._layout.uploads / f"{file_id}.json")
        return None if raw is None else _decode_meta(raw)

    def read_upload(self, file_id: str) -> bytes | None:
        if not is_valid_id(file_id):
            return None
        return read_if_exists(self._layout.uploads / f"{file_id}.bin")

    def expire_upload(self, file_id: str) -> None:
        meta = self.get_upload(file_id)
        if meta is None:
            return
        (self._layout.uploads / f"{file_id}.bin").unlink(missing_ok=True)
        expired = UploadedFile(
            file_id=meta.file_id,
            display_name=meta.display_name,
            size_bytes=meta.size_bytes,
            file_format=meta.file_format,
            created_at=meta.created_at,
            expires_at=meta.expires_at,
            expired=True,
        )
        write_atomic(self._layout.uploads / f"{file_id}.json", _encode_meta(expired))

    def delete_upload(self, file_id: str) -> None:
        if not is_valid_id(file_id):
            return
        (self._layout.uploads / f"{file_id}.bin").unlink(missing_ok=True)
        (self._layout.uploads / f"{file_id}.json").unlink(missing_ok=True)

    def list_uploads(self) -> list[UploadedFile]:
        items = []
        for path in self._layout.uploads.glob("*.json"):
            raw = read_if_exists(path)
            if raw is not None:
                items.append(_decode_meta(raw))
        return items

    # --- Outputs ---
    def save_output(self, job_id: str, kind: OutputKind, data: bytes) -> None:
        write_atomic(self._layout.outputs / f"{job_id}{OUTPUT_SUFFIX[kind]}", data)

    def read_output(self, job_id: str, kind: OutputKind) -> bytes | None:
        if not is_valid_id(job_id):
            return None
        return read_if_exists(self._layout.outputs / f"{job_id}{OUTPUT_SUFFIX[kind]}")

    def delete_outputs(self, job_id: str) -> None:
        if not is_valid_id(job_id):
            return
        for suffix in OUTPUT_SUFFIX.values():
            (self._layout.outputs / f"{job_id}{suffix}").unlink(missing_ok=True)
