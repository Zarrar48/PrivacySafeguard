from app.domain.entities import ReadResult, UploadedFile
from app.domain.errors import Expired, FileNotFound
from app.domain.ports import Clock, DatasetReader, FileRepository


class DatasetLoader:
    def __init__(self, reader: DatasetReader, files: FileRepository, clock: Clock) -> None:
        self._reader = reader
        self._files = files
        self._clock = clock

    def load(self, file_id: str, sheet: str | None) -> tuple[UploadedFile, ReadResult]:
        meta = self._files.get_upload(file_id)
        if meta is None:
            raise FileNotFound
        if meta.expired or meta.expires_at <= self._clock.now():
            raise Expired
        data = self._files.read_upload(file_id)
        if data is None:
            raise Expired
        return meta, self._reader.read(data, meta.file_format, sheet)
