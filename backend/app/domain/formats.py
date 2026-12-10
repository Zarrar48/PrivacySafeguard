from app.domain.enums import FileFormat
from app.domain.errors import UnsupportedFileType

EXTENSIONS: dict[str, FileFormat] = {
    ".csv": FileFormat.CSV,
    ".tsv": FileFormat.TSV,
    ".txt": FileFormat.TXT,
    ".xlsx": FileFormat.XLSX,
    ".xls": FileFormat.XLS,
}


def format_from_name(name: str) -> FileFormat:
    dot = name.rfind(".")
    extension = name[dot:].lower() if dot >= 0 else ""
    try:
        return EXTENSIONS[extension]
    except KeyError:
        raise UnsupportedFileType from None
