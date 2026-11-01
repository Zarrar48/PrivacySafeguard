from app.infrastructure.storage.layout import (
    StorageLayout,
    is_valid_id,
    read_if_exists,
    write_atomic,
)


class LocalKeyRepository:
    def __init__(self, layout: StorageLayout) -> None:
        self._layout = layout

    def save(self, job_id: str, key: bytes) -> None:
        write_atomic(self._layout.keys / f"{job_id}.key", key)

    def read(self, job_id: str) -> bytes | None:
        if not is_valid_id(job_id):
            return None
        return read_if_exists(self._layout.keys / f"{job_id}.key")

    def delete(self, job_id: str) -> None:
        if is_valid_id(job_id):
            (self._layout.keys / f"{job_id}.key").unlink(missing_ok=True)
