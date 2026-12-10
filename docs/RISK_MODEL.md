# Risk model

PrivacyGuard scores how identifying a dataset is on a 0 to 100 scale, before and after protection. The score is a heuristic for comparing two versions of the same file. It is not a formal anonymity guarantee (no k-anonymity or differential privacy).

## Column risk

Each detected column gets a risk `r` between 0 and 1:

```
r = Sensitivity × Exposure × Confidence × Uniqueness
```

| Factor | Meaning | How it is computed |
|---|---|---|
| **Sensitivity (S)** | How damaging the entity is if exposed | Fixed weight per entity type (table below) |
| **Exposure (E)** | Share of the value that is still visible | Multiplier for the protection method, times the share of non-empty cells |
| **Confidence (C)** | How sure detection is | The detection confidence of the column |
| **Uniqueness (U)** | How well the value singles out a row | Distinct non-empty values divided by non-empty values, measured on the **transformed** values |

Uniqueness is measured on the encrypted values. Fernet, RSA and S-AES use a random IV or padding, so equal values encrypt differently and every token is distinct. Vigenère and monoalphabetic substitution are deterministic, so equal values stay equal and keep the column's original uniqueness.

### Sensitivity weights

| Entity | Weight | Entity | Weight |
|---|---|---|---|
| `PK_CNIC` | 1.00 | `AGE` | 0.45 |
| `PK_PHONE`, `PHONE_NUMBER` | 0.85 | `LOCATION` | 0.40 |
| `EMAIL_ADDRESS` | 0.80 | `CITY` | 0.35 |
| `PERSON` | 0.75 | `DATE_TIME` | 0.30 |
| `DATE_OF_BIRTH` | 0.70 | `DEPARTMENT` | 0.30 |
| `SALARY`, `SENSITIVE_ATTRIBUTE` | 0.65 | `GENDER` | 0.30 |

The first nine rows come from the project brief. `LOCATION`, `GENDER`, `SENSITIVE_ATTRIBUTE` and `DATE_TIME` are extensions.

### Exposure multipliers

| Method | Exposure | Why |
|---|---|---|
| None (kept) | 1.00 | The value is in clear |
| Fernet | 0.05 | AES-128 with an HMAC; only the key opens it |
| RSA | 0.05 | RSA-2048 with OAEP; only the private key opens it |
| S-AES | 0.50 | 16-bit key: all 65,536 keys can be tried in moments |
| Vigenère | 0.50 | Repeating key, kept spaces and symbols; equal values look equal |
| Monoalphabetic | 0.60 | Letter frequencies reveal the alphabet; equal values look equal |

Every method is reversible with its key. The exposure says how much an attacker without the key can still learn.

## Dataset score

```
score = round(100 × (0.7 × max(r) + 0.3 × mean(top three r)))
```

The score is clamped to 0 to 100. The peak term makes one exposed critical identifier dominate. The top-three term rewards fixing several columns, not just one.

| Score | Level |
|---|---|
| 0 to 25 | Low |
| 26 to 50 | Medium |
| 51 to 75 | High |
| 76 to 100 | Critical |

The API returns every column's contribution (`points`, 0 to 100) and the top three drivers so the interface can explain the score.

## Detection confidence

| Signal | Confidence |
|---|---|
| Value match ratio × mean pattern or NLP score, when at least 60% of sampled values match | `ratio × score` |
| The same, when the header also hints at the entity | Above plus 0.09, capped at 0.99 |
| Header hint only | 0.60 |
| Bare 13-digit number under a CNIC header | 0.60 |
| User override | 0.99 |

Pattern recognizers score 0.90 (`PK_CNIC`) and 0.80 (`PK_PHONE`). spaCy results score 0.85. Numeric and gazetteer checks score 0.90 and 0.85.

## Worked example: `sample_data/sample.csv`

Default policy: every detected column encrypted with Fernet, department kept.

| Column | Entity | Before `r` | After `r` (Fernet) |
|---|---|---|---|
| `cnic` | `PK_CNIC` | 0.99 | 0.05 |
| `email` | `EMAIL_ADDRESS` | 0.79 | 0.04 |
| `phone` | `PK_PHONE` | 0.76 | 0.04 |
| `name` | `PERSON` | 0.70 | 0.04 |
| `salary` | `SALARY` | 0.64 | 0.03 |
| `age` | `AGE` | 0.45 | 0.02 |
| `city` | `CITY` | 0.33 | 0.02 |
| `department` | `DEPARTMENT` | 0.18 | 0.18 |

Result: **95 (Critical) before** and **15 (Low) after**. The acceptance targets are at least 76 before and at most 50 after. The project brief's reference figures differ only because they assumed slightly different detection confidences. The residual risk is the department column, which the default policy keeps.

The same columns with one cipher for all of them:

| Cipher | Score after |
|---|---|
| Fernet | 15 (Low) |
| RSA | 15 (Low) |
| S-AES | 47 (Medium) |
| Vigenère | 47 (Medium) |
| Monoalphabetic | 57 (High) |

These figures were produced by running the pipeline, and the test suite asserts the headline scores within a few points and the order RSA < S-AES < monoalphabetic. The teaching ciphers are scored honestly: a file protected only with a substitution alphabet stays above the acceptance target.

## Limits

- Uniqueness only looks at single columns. Combinations of quasi-identifiers (age band plus city plus department) can still single people out.
- Small datasets inflate uniqueness. Three rows are always three distinct values.
- Detection is heuristic. Review the detected columns before trusting a score.
