class DomainError(Exception):
    code = "internal_error"
    message = "An unexpected error occurred."

    def __init__(self) -> None:
        super().__init__(self.message)


class UnsupportedFileType(DomainError):
    code = "unsupported_file_type"
    message = "Only .csv, .xlsx and .xls files are supported."


class FileTooLarge(DomainError):
    code = "file_too_large"
    message = "The file is larger than the maximum allowed size."


class InvalidFile(DomainError):
    code = "invalid_file"
    message = "The file could not be read as a valid dataset."


class EmptyDataset(InvalidFile):
    message = "The file contains no data."


class RowLimitExceeded(InvalidFile):
    message = "The file has more rows than the configured limit."


class ColumnLimitExceeded(InvalidFile):
    message = "The file has more columns than the configured limit."


class SheetNotFound(InvalidFile):
    message = "The requested sheet does not exist in this workbook."


class ValidationFailed(DomainError):
    code = "validation_error"
    message = "The request is invalid."


class FileNotFound(DomainError):
    code = "file_not_found"
    message = "The file was not found."


class JobNotFound(DomainError):
    code = "job_not_found"
    message = "The job was not found."


class Expired(DomainError):
    code = "expired"
    message = "This item has expired and was removed."


class DecryptionFailed(DomainError):
    code = "decryption_failed"
    message = "Decryption failed. Check the file and the key and try again."


class RateLimited(DomainError):
    code = "rate_limited"
    message = "Too many requests. Please wait a moment and try again."
