import type {
  Category,
  CipherMethod,
  EntityType,
  FileFormat,
  ProtectionMethod,
  RiskLevel,
} from '@/types/api';

export const ENTITY_LABEL: Record<EntityType, string> = {
  PK_CNIC: 'CNIC',
  PK_PHONE: 'Phone number',
  PHONE_NUMBER: 'Phone number',
  EMAIL_ADDRESS: 'Email address',
  PERSON: 'Person name',
  LOCATION: 'Location',
  DATE_TIME: 'Date or time',
  AGE: 'Age',
  CITY: 'City',
  DEPARTMENT: 'Department',
  GENDER: 'Gender',
  DATE_OF_BIRTH: 'Date of birth',
  SALARY: 'Salary',
  SENSITIVE_ATTRIBUTE: 'Sensitive attribute',
};

export const STAMP_LABEL: Record<EntityType, string> = {
  PK_CNIC: 'CNIC',
  PK_PHONE: 'PHONE',
  PHONE_NUMBER: 'PHONE',
  EMAIL_ADDRESS: 'EMAIL',
  PERSON: 'NAME',
  LOCATION: 'PLACE',
  DATE_TIME: 'DATE',
  AGE: 'AGE',
  CITY: 'CITY',
  DEPARTMENT: 'DEPT',
  GENDER: 'GENDER',
  DATE_OF_BIRTH: 'BIRTH',
  SALARY: 'SALARY',
  SENSITIVE_ATTRIBUTE: 'PRIVATE',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  critical_identifier: 'Critical identifier',
  direct_identifier: 'Direct identifier',
  quasi_identifier: 'Quasi-identifier',
  sensitive_attribute: 'Sensitive attribute',
};

export const METHOD_LABEL: Record<ProtectionMethod, string> = {
  none: 'Keep',
  fernet: 'Fernet',
  rsa: 'RSA',
  saes: 'S-AES',
  vigenere: 'Vigenère',
  monoalphabetic: 'Monoalphabetic',
};

export const METHOD_SUMMARY: Record<ProtectionMethod, string> = {
  none: 'Leave the values as they are.',
  fernet:
    'AES-128 in CBC mode with an HMAC-SHA256 check and a fresh random IV per cell. Any change is detected. Recommended.',
  rsa: 'RSA-2048 with OAEP padding. The public key encrypts each value; only the private key in your key file opens it.',
  saes: 'Simplified AES: 16-bit blocks, a 16-bit key and two rounds, chained in CBC mode with a random IV.',
  vigenere:
    'Polyalphabetic shift of every letter and digit by a 16-character key. Equal values look the same.',
  monoalphabetic:
    'Swaps every letter and digit for another, always the same way. Spaces and symbols stay put.',
};

export const CIPHER_METHODS: CipherMethod[] = [
  'fernet',
  'rsa',
  'saes',
  'vigenere',
  'monoalphabetic',
];

export const TEACHING_CIPHERS: ReadonlySet<ProtectionMethod> = new Set<ProtectionMethod>([
  'saes',
  'vigenere',
  'monoalphabetic',
]);

export const TEACHING_WARNING: Partial<Record<ProtectionMethod, string>> = {
  saes: 'Teaching cipher: its 65,536 keys can all be tried in a moment.',
  vigenere: 'Teaching cipher: repeated keys and kept spacing make it easy to break.',
  monoalphabetic: 'Teaching cipher: letter frequencies give the key away.',
};

export const LEVEL_LABEL: Record<RiskLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const ENTITY_TYPES = Object.keys(ENTITY_LABEL) as EntityType[];

export const FORMAT_LABEL: Record<FileFormat, string> = {
  csv: 'CSV',
  tsv: 'TSV',
  txt: 'Text',
  xlsx: 'Excel',
  xls: 'Excel 97-2003',
};
