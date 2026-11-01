from app.domain.enums import Category, EntityType

# --- Categories ---
CATEGORY_BY_ENTITY: dict[EntityType, Category] = {
    EntityType.PK_CNIC: Category.CRITICAL_IDENTIFIER,
    EntityType.PERSON: Category.DIRECT_IDENTIFIER,
    EntityType.EMAIL_ADDRESS: Category.DIRECT_IDENTIFIER,
    EntityType.PHONE_NUMBER: Category.DIRECT_IDENTIFIER,
    EntityType.PK_PHONE: Category.DIRECT_IDENTIFIER,
    EntityType.AGE: Category.QUASI_IDENTIFIER,
    EntityType.CITY: Category.QUASI_IDENTIFIER,
    EntityType.DEPARTMENT: Category.QUASI_IDENTIFIER,
    EntityType.GENDER: Category.QUASI_IDENTIFIER,
    EntityType.DATE_OF_BIRTH: Category.QUASI_IDENTIFIER,
    EntityType.LOCATION: Category.QUASI_IDENTIFIER,
    EntityType.DATE_TIME: Category.QUASI_IDENTIFIER,
    EntityType.SALARY: Category.SENSITIVE_ATTRIBUTE,
    EntityType.SENSITIVE_ATTRIBUTE: Category.SENSITIVE_ATTRIBUTE,
}

# --- Sensitivity weights ---
SENSITIVITY_BY_ENTITY: dict[EntityType, float] = {
    EntityType.PK_CNIC: 1.00,
    EntityType.PK_PHONE: 0.85,
    EntityType.PHONE_NUMBER: 0.85,
    EntityType.EMAIL_ADDRESS: 0.80,
    EntityType.PERSON: 0.75,
    EntityType.DATE_OF_BIRTH: 0.70,
    EntityType.SALARY: 0.65,
    EntityType.SENSITIVE_ATTRIBUTE: 0.65,
    EntityType.AGE: 0.45,
    EntityType.LOCATION: 0.40,
    EntityType.CITY: 0.35,
    EntityType.DATE_TIME: 0.30,
    EntityType.DEPARTMENT: 0.30,
    EntityType.GENDER: 0.30,
}

PHONE_ENTITIES = frozenset({EntityType.PK_PHONE, EntityType.PHONE_NUMBER})


def category_of(entity_type: EntityType) -> Category:
    return CATEGORY_BY_ENTITY[entity_type]


def sensitivity_of(entity_type: EntityType) -> float:
    return SENSITIVITY_BY_ENTITY[entity_type]
