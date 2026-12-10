class DomainError(Exception):
    code = "internal_error"
    message = "An unexpected error occurred."

    def __init__(self) -> None:
        super().__init__(self.message)


class UnsupportedFileType(DomainError):
    code = "unsupported_file_type"
    message = "Only .csv, .tsv, .txt, .xlsx and .xls files are supported."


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


class NothingToDecrypt(DomainError):
    code = "nothing_to_decrypt"
    message = "This file has no cells encrypted by PrivacyGuard."


class NoKey(DomainError):
    code = "no_key"
    message = "Nothing was encrypted in this job, so it has no key."


# --- Key history and device unlock ---
class VaultLocked(DomainError):
    code = "vault_locked"
    message = "Unlock your key history to continue."


class UnlockFailed(DomainError):
    code = "unlock_failed"
    message = "Verification failed. Try again."


class UnlockNotSetUp(DomainError):
    code = "unlock_not_set_up"
    message = "Set up device unlock first."


class WeakPassword(ValidationFailed):
    message = "Use a password of 8 to 128 characters."


class HistoryEntryNotFound(DomainError):
    code = "history_entry_not_found"
    message = "This history entry was not found."


class SavedKeyNotFound(DomainError):
    code = "saved_key_not_found"
    message = "No saved key matches this file."
