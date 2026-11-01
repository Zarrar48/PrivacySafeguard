import type { Category, EntityType, ProtectionMethod, RiskLevel } from '@/types/api';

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
  mask: 'Mask',
  redact: 'Redact',
  pseudonymize: 'Pseudonymize',
  hash: 'Hash',
  generalize: 'Generalize',
};

export const METHOD_SUMMARY: Record<ProtectionMethod, string> = {
  none: 'Leave the values as they are.',
  mask: 'Hide part of each value and keep its shape.',
  redact: 'Replace every value with a fixed word.',
  pseudonymize: 'Replace each value with a consistent ID such as USER_001.',
  hash: 'Replace each value with a one-way SHA-256 digest.',
  generalize: 'Turn exact values into ranges or regions.',
};

export const LEVEL_LABEL: Record<RiskLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const ENTITY_TYPES = Object.keys(ENTITY_LABEL) as EntityType[];
