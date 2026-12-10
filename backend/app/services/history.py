from collections.abc import Collection

from app.core.security import sanitize_stem
from app.domain.cells import key_file_bytes
from app.domain.entities import CellKey, HistoryEntry
from app.domain.errors import HistoryEntryNotFound, SavedKeyNotFound
from app.domain.ports import HistoryRepository
from app.services.results import DownloadPayload
from app.services.vault import VaultService

KEY_MEDIA_TYPE = "application/json"


class HistoryService:
    def __init__(self, history: HistoryRepository, vault: VaultService) -> None:
        self._history = history
        self._vault = vault

    def entries(self, token: str | None) -> list[HistoryEntry]:
        self._vault.require(token)
        return self._history.list_entries()

    def key(self, token: str | None, entry_id: str) -> DownloadPayload:
        self._vault.require(token)
        entry = self._history.get(entry_id)
        keys = None if entry is None else self._history.read_keys(entry_id)
        if entry is None or keys is None:
            raise HistoryEntryNotFound
        return DownloadPayload(
            key_file_bytes(keys), f"{sanitize_stem(entry.source_name)}.key", KEY_MEDIA_TYPE
        )

    def delete(self, token: str | None, entry_id: str) -> None:
        self._vault.require(token)
        if self._history.get(entry_id) is None:
            raise HistoryEntryNotFound
        self._history.delete(entry_id)

    def saved_keys(self, token: str | None, key_ids: Collection[str]) -> dict[str, CellKey]:
        self._vault.require(token)
        found = self._history.keys_by_id(key_ids)
        if set(key_ids) - set(found):
            raise SavedKeyNotFound
        return found
