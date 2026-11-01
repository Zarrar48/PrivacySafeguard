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

Because uniqueness is measured after protection, generalization and masking lower risk twice: through exposure and through fewer distinct values.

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

| Method | Exposure |
|---|---|
| None (raw) | 1.00 |
| Generalize | 0.40 |
| Mask | 0.30 |
| Pseudonymize | 0.15 |
| Hash, salted (HMAC-SHA256, random per-job salt) | 0.10 |
| Hash, unsalted (plain SHA-256) | 0.30 |
| Redact | 0.00 |

Unsalted hashes score higher because anyone holding another dataset with the same identifiers can link the two.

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

Default policy: CNIC masked, phone masked, name pseudonymized, email hashed (salted), age, city and salary generalized, department left alone.

| Column | Entity | Before `r` | After `r` |
|---|---|---|---|
| `cnic` | `PK_CNIC` | 0.99 | 0.30 |
| `email` | `EMAIL_ADDRESS` | 0.79 | 0.08 |
| `phone` | `PK_PHONE` | 0.76 | 0.15 |
| `name` | `PERSON` | 0.70 | 0.11 |
| `salary` | `SALARY` | 0.64 | 0.09 |
| `age` | `AGE` | 0.45 | 0.06 |
| `city` | `CITY` | 0.33 | 0.09 |
| `department` | `DEPARTMENT` | 0.18 | 0.18 |

Result: **95 (Critical) before** and **27 (Medium) after**. The acceptance targets are at least 76 before and at most 50 after. The project brief's reference figures (about 92 and about 26) differ only because they assumed slightly different detection confidences.

The table above was produced by running the pipeline, and the test suite asserts the headline scores within a few points. After protection the residual risk comes from the CNIC area prefix (the five visible digits still differ in every row, so uniqueness stays at 1), the department column that the default policy leaves alone, and the masked phone numbers, which split into two format groups.

## Limits

- Uniqueness only looks at single columns. Combinations of quasi-identifiers (age band plus city plus department) can still single people out.
- Small datasets inflate uniqueness. Three rows are always three distinct values.
- Detection is heuristic. Review the detected columns before trusting a score.
