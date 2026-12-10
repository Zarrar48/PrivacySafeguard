from enum import StrEnum


class EntityType(StrEnum):
    PERSON = "PERSON"
    EMAIL_ADDRESS = "EMAIL_ADDRESS"
    PHONE_NUMBER = "PHONE_NUMBER"
    PK_PHONE = "PK_PHONE"
    PK_CNIC = "PK_CNIC"
    LOCATION = "LOCATION"
    DATE_TIME = "DATE_TIME"
    AGE = "AGE"
    CITY = "CITY"
    DEPARTMENT = "DEPARTMENT"
    GENDER = "GENDER"
    DATE_OF_BIRTH = "DATE_OF_BIRTH"
    SALARY = "SALARY"
    SENSITIVE_ATTRIBUTE = "SENSITIVE_ATTRIBUTE"


class Category(StrEnum):
    CRITICAL_IDENTIFIER = "critical_identifier"
    DIRECT_IDENTIFIER = "direct_identifier"
    QUASI_IDENTIFIER = "quasi_identifier"
    SENSITIVE_ATTRIBUTE = "sensitive_attribute"


class RiskLevel(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ProtectionMethod(StrEnum):
    NONE = "none"
    FERNET = "fernet"
    RSA = "rsa"
    SAES = "saes"
    VIGENERE = "vigenere"
    MONOALPHABETIC = "monoalphabetic"


CIPHER_METHODS: tuple[ProtectionMethod, ...] = (
    ProtectionMethod.FERNET,
    ProtectionMethod.RSA,
    ProtectionMethod.SAES,
    ProtectionMethod.VIGENERE,
    ProtectionMethod.MONOALPHABETIC,
)
LEGACY_METHODS: dict[str, ProtectionMethod] = {"encrypt": ProtectionMethod.FERNET}


class FileFormat(StrEnum):
    CSV = "csv"
    TSV = "tsv"
    TXT = "txt"
    XLSX = "xlsx"
    XLS = "xls"


TEXT_FORMATS = frozenset({FileFormat.CSV, FileFormat.TSV, FileFormat.TXT})


class JobKind(StrEnum):
    ENCRYPT = "encrypt"
    DECRYPT = "decrypt"


class JobStatus(StrEnum):
    COMPLETED = "completed"
    EXPIRED = "expired"


class OutputKind(StrEnum):
    PROTECTED = "protected"
    AUDIT = "audit"
    DECRYPTED = "decrypted"
