# Course mapping: Information Security

This maps PrivacyGuard to the topics of an Information Security course: secret-key cryptography, the security services, the attacks the design addresses and the limits that remain.

## Secret-key (symmetric) cryptography

The five ingredients of a symmetric cipher and where each one is in the project:

| Ingredient | In PrivacyGuard |
|---|---|
| **Plaintext** | The protected dataset: CSV or `.xlsx` bytes wrapped in a small container (header length, JSON header, data) and compressed with zlib |
| **Encryption algorithm** | Fernet, from the `cryptography` library: AES-128 in CBC mode with PKCS7 padding, authenticated with HMAC-SHA256 |
| **Secret key** | A fresh 256-bit value from `Fernet.generate_key()` (128 bits for AES, 128 bits for the HMAC), written as URL-safe base64 in the `.key` file |
| **Ciphertext** | The Fernet token (version byte, timestamp, random IV, AES ciphertext, HMAC) behind the `PGUARD1\n` marker in the `.pguard` file |
| **Decryption algorithm** | Verify the HMAC first, then decrypt with AES-CBC, then decompress and parse the container |

Plaintext, ciphertext and key are three separate files or values: the dataset never leaves the backend unencrypted, the `.pguard` file is safe to send, and the `.key` file is the one secret that must travel on a different channel.

The key must stay secret because the algorithm is public. That is Kerckhoffs's principle: the security rests on the key, not on hiding how Fernet works.

## Security services

| Service | How it is provided |
|---|---|
| **Confidentiality** | Encryption of the protected dataset, plus field-level protection (masking, redaction, pseudonymization, hashing, generalization) before encryption, so even a decrypted copy exposes less |
| **Integrity** | The HMAC in every Fernet token. Flip one bit and decryption fails. The audit report records a SHA-256 of the `.pguard` file so a recipient can check what they received |
| **Authentication (of the message)** | Because the HMAC key is part of the shared secret, a valid token shows the sender knew the key. It does not identify a person |
| **Access control** | The key gates decryption. Keys and files expire automatically, jobs can be purged, and the service listens on `127.0.0.1` only. There are no user accounts |
| **Availability** | Limits on size, rows and request rate keep the local service responsive. Cleanup keeps storage from growing |
| **Privacy** | The risk model scores identifying power before and after protection, and the audit report records what changed without exposing values |

## Attacks and how the design answers them

| Attack | Defence |
|---|---|
| Eavesdropping on the file | Authenticated encryption |
| Tampering, bit flipping, truncation | HMAC check, same generic failure for every cause |
| Padding-oracle and error-message probing | One `decryption_failed` code, one fixed message, no timing or wording differences by cause |
| Brute-forcing the key | 128-bit AES key and 128-bit HMAC key, rate limit on decrypt |
| Replaying an old file | Fresh key per job and expiry of keys and files |
| Key leakage through logs or errors | Keys are never logged or returned in an error, and a redaction filter removes anything shaped like a key. Tests search logs and responses |
| Dictionary or rainbow attack on hashed identifiers | HMAC-SHA256 with a random per-job salt that is discarded. Unsalted hashing is an explicit, warned option |
| Linkage across datasets (a privacy attack) | Pseudonyms are consistent only within one job, salted hashes differ per job, and generalization reduces uniqueness |
| CSV and spreadsheet formula injection | Leading apostrophe in CSV, string-typed cells in `.xlsx`, counted in the audit |
| Zip bombs and decompression bombs | Caps on uncompressed `.xlsx` size and on decompressed `.pguard` size |
| Path traversal | Generated storage names, sanitized display names and strict id checks |
| Cross-site and mixed-content risks | CORS allow-list, security headers, strict content security policy, no third-party scripts |

## Limits worth discussing

- **No non-repudiation.** With a shared secret, either party could have produced a valid file. Digital signatures (public-key cryptography) would be needed for that.
- **Key distribution.** The tool generates a key but cannot deliver it. The safe delivery of the key (a different channel from the file) is left to the user. Public-key cryptography or a key agreement protocol would solve this and is a natural extension.
- **Symmetric trust.** Anyone holding the key can decrypt. There is no per-recipient access control.
- **Heuristics.** Detection and risk scoring are estimates. Generalization and masking are not formal anonymity guarantees (no k-anonymity or differential privacy).
- **Endpoint security.** None of this helps if the computer itself is compromised.
- **Fernet's parameters.** AES-128 is adequate for this purpose, and CBC is used together with an HMAC (encrypt-then-MAC), which avoids the classic CBC pitfalls.

## Experiments to try

1. Encrypt `sample_data/sample.csv`, flip a byte of the `.pguard` file in a hex editor and decrypt: the same generic failure as a wrong key.
2. Decrypt with a key from a different job: same failure.
3. Compare two jobs on the same file: different keys, different ciphertext, different salted hashes.
4. Turn off salted hashes and compare the hash of the same email across two jobs: identical, which is why it is warned about.
5. Wait for the key to expire (or set `PG_KEY_TTL_MINUTES=1`) and request it again: `410 expired`.
