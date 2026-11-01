import uuid
from datetime import UTC, datetime


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(tz=UTC)


class UuidGenerator:
    def new_id(self) -> str:
        return uuid.uuid4().hex
