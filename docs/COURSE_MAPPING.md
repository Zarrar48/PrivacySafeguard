# Course mapping: Information Security

This maps PrivacyGuard to the topics of an Information Security course: classical ciphers, secret-key and public-key cryptography, the security services, the attacks the design addresses and the limits that remain.

Every column can use one of five ciphers, and each one decrypts back to the original value with its key:

| Cipher | Course topic | Key | Token |
|---|---|---|---|
| Monoalphabetic substitution | Classical cipher, one fixed alphabet | A permutation of the 62 letters and digits | `PGM.<key id>.<text>` |
| Vigenère | Classical polyalphabetic cipher | 16 characters from the same 62 | `PGV.<key id>.<text>` |
| Simplified AES | Block cipher structure (S-AES, Stallings) | 16 bits, four hex digits | `PGS.<key id>.<hex>` |
| RSA | Public-key cryptography | A 2048-bit key pair (the private key in PEM) | `PGR.<key id>.<base64>` |
| Fernet | Modern authenticated symmetric encryption (default) | 256 bits: 128 for AES, 128 for HMAC | `PG1.<key id>.<Fernet token>` |

## Classical ciphers

Both work on the alphabet `0-9 A-Z a-z` (62 characters). Every other character (spaces, `@`, `-`, `.`) passes through unchanged, which keeps the shape of the value visible.

- **Monoalphabetic substitution.** The key is a random permutation of the alphabet. Encryption replaces each character with the one at the same position in the permutation (`str.translate`); decryption uses the inverse table. Equal letters always map to equal letters, so letter frequencies, repeated values and known values reveal the key.
- **Vigenère (polyalphabetic).** The key is 16 random characters. Character *i* of the value is shifted by the position of key character *i mod 16*: `c = (p + k) mod 62`, and `p = (c − k) mod 62` to decrypt. Characters outside the alphabet do not use up a key character. One letter maps to several letters depending on its position, which flattens single-letter frequencies, but the key repeats and every cell starts at key position 0, so equal values encrypt equally and Kasiski-style analysis breaks it.

## Simplified AES

S-AES, as taught by Stallings, on 16-bit blocks with a 16-bit key and two rounds:

- **State.** Four nibbles in a 2 × 2 matrix, filled column by column.
- **Round functions.** SubNibbles with the S-AES S-box, ShiftRows (swap the two nibbles of the second row), MixColumns over GF(2⁴) with the polynomial x⁴ + x + 1 and the matrix `[[1, 4], [4, 1]]` (inverse `[[9, 2], [2, 9]]`), and AddRoundKey.
- **Rounds.** AddRoundKey with K0; round 1 with all four functions and K1; round 2 without MixColumns and with K2.
- **Key expansion.** Six 8-bit words with RotNib, SubNib and the round constants `0x80` and `0x30`.
- **Mode.** Values are UTF-8, padded to whole 2-byte blocks (PKCS7 style) and chained in CBC mode with a random 16-bit IV, so equal values encrypt differently. The token payload is the IV and the blocks in hex.

The tests check the textbook example (plaintext `0x6F6B`, key `0xA73B`, ciphertext `0x0738`), the key expansion, every round function against its inverse, and all 65,536 blocks for one key. The same 65,536 is the whole key space, which is why S-AES is a teaching cipher.

## Public-key cryptography: RSA

- **Keys.** A fresh 2048-bit key pair per job, public exponent 65537, from `cryptography`. The public key encrypts; the private key, saved in the key file as PKCS8 PEM, decrypts.
- **Padding.** OAEP with MGF1 and SHA-256. Raw "textbook" RSA would be deterministic and malleable; OAEP adds randomness and a check, so equal values encrypt differently and a changed token fails.
- **Hybrid encryption.** RSA is slow and fits at most 190 bytes per 2048-bit OAEP block (256 − 2 × 32 − 2), so, as in PGP and TLS, it encrypts a key rather than the data. Each batch of cells gets a random AES-256-GCM key; RSA-OAEP wraps that key once, and every cell carries the wrapped key, its own nonce and its AES-GCM ciphertext. Any cell still opens with only the private key. Files from before this change, with raw OAEP blocks in each cell, still decrypt.
- **Key id.** The first 12 hex digits of SHA-256 over the public key (SubjectPublicKeyInfo DER), so the file names its key pair without revealing the private key.

RSA here shows the public-key idea: someone holding only the public key could encrypt for you, and only your private key opens it. PrivacyGuard keeps both halves in your key file because one person both encrypts and decrypts.

## Secret-key (symmetric) cryptography

The five ingredients of a symmetric cipher and where each one is in the project, for the default cipher Fernet:

| Ingredient | In PrivacyGuard |
|---|---|
| **Plaintext** | Each non-empty cell of a column set to Fernet, as UTF-8 text |
| **Encryption algorithm** | Fernet, from the `cryptography` library: AES-128 in CBC mode with PKCS7 padding, authenticated with HMAC-SHA256 |
| **Secret key** | A fresh 256-bit value from `Fernet.generate_key()` (128 bits for AES, 128 bits for the HMAC), written as URL-safe base64 in the JSON `.key` file next to the keys of any other cipher used |
| **Ciphertext** | One Fernet token per cell (version byte, timestamp, random IV, AES ciphertext, HMAC), written as `PG1.<key id>.<token>` in the same cell of the same file format |
| **Decryption algorithm** | Find the tokens, pick the key whose id and cipher match, verify each HMAC, then decrypt with AES-CBC and write the original value back in place |

Plaintext, ciphertext and key are kept apart: the encrypted columns never leave the backend in clear, the protected file is safe to send, and the `.key` file is the one secret that must travel on a different channel. The key id is an HMAC of the key, so the file names its key without revealing it.

The key must stay secret because the algorithm is public. That is Kerckhoffs's principle: the security rests on the key, not on hiding how Fernet works.

## Security services

| Service | How it is provided |
|---|---|
| **Confidentiality** | Field-level encryption of the chosen columns with the cipher picked for each. Fernet and RSA are strong; S-AES, Vigenère and monoalphabetic substitution show how weaker designs fail |
| **Integrity** | The HMAC in every Fernet token and the GCM tag in every RSA cell. Flip one bit of such a token and decryption fails. The teaching ciphers have no integrity check. The audit report records a SHA-256 of the protected file so a recipient can check what they received |
| **Authentication (of the message)** | Because the HMAC key is part of the shared secret, a valid token shows the sender knew the key. It does not identify a person |
| **Authentication (of the user)** | Saved keys need a WebAuthn check with user verification: something you have (the device's private key) plus something you know or are (PIN, pattern, fingerprint, face). A salted scrypt password is the fallback |
| **Access control** | The key gates decryption, and an unlocked session gates the key history. Job files expire automatically, jobs can be purged, and the service listens on `127.0.0.1` only |
| **Availability** | Limits on size, rows and request rate keep the local service responsive. Cleanup keeps storage from growing |
| **Privacy** | The risk model scores identifying power before and after protection, and the audit report records what changed without exposing values |

## Attacks and how the design answers them

| Attack | Defence |
|---|---|
| Eavesdropping on the file | Authenticated encryption |
| Tampering, bit flipping, truncation | HMAC check, same generic failure for every cause |
| Padding-oracle and error-message probing | One `decryption_failed` code, one fixed message, no timing or wording differences by cause |
| Brute-forcing the key | 128-bit AES and HMAC keys for Fernet and 2048-bit RSA. S-AES (2¹⁶ keys) is open to it on purpose, as a lesson |
| Frequency analysis on encrypted columns | A random IV (Fernet, S-AES) or a random nonce (RSA's AES-GCM layer), so equal values encrypt differently. Vigenère and monoalphabetic substitution are deterministic and fall to it, and the risk score says so |
| Guessing the unlock password | scrypt with a random salt, and 5 wrong tries in 5 minutes block password unlock |
| Replaying a captured unlock | Random single-use challenges that expire after 3 minutes, origin and RP ID checks |
| Cloning a device key | The signature counter must go up; a counter that goes back is refused |
| Key leakage through logs or errors | Keys are never logged or returned in an error, and a redaction filter removes anything shaped like a key. Tests search logs and responses |
| Chosen-ciphertext attacks on RSA | OAEP padding instead of textbook RSA |
| Linkage across datasets (a privacy attack) | Every job gets new keys, so the same value encrypts differently in two files, even with the deterministic teaching ciphers |
| CSV and spreadsheet formula injection | Every written value starts with `PG`, so it cannot be a formula. Kept and decrypted values are written exactly as they were |
| Someone at an unattended browser | The key history locks itself when you leave its page, and a lock is asked for on every visit until one is set |
| Zip bombs | A cap on the uncompressed size of `.xlsx` members |
| Path traversal | Generated storage names, sanitized display names and strict id checks |
| Cross-site and mixed-content risks | CORS allow-list, security headers, strict content security policy, no third-party scripts |

## Limits worth discussing

- **No non-repudiation.** With a shared secret, either party could have produced a valid file. RSA is used for encryption only; RSA signatures would be needed for that.
- **Key distribution.** The tool generates keys but cannot deliver them. The safe delivery of the key file (a different channel from the file) is left to the user. Sending only an RSA public key to a sender, so that only the recipient's private key decrypts, is the natural extension.
- **Symmetric trust.** Anyone holding the key can decrypt. There is no per-recipient access control.
- **Keys at rest.** The key history wraps keys with a master key stored beside it. The device lock stops someone at the browser, not someone who can copy `storage/`. A hardware-backed key store would close that gap.
- **Token position.** Tokens are not bound to their row or column, so encrypted cells could be swapped without breaking decryption. The file's SHA-256 in the audit report detects it.
- **Heuristics.** Detection and risk scoring are estimates. Kept columns are not anonymized (no k-anonymity or differential privacy).
- **Teaching ciphers.** S-AES, Vigenère and monoalphabetic substitution are there to be studied and broken, not to protect real data. The interface and the audit label them.
- **Endpoint security.** None of this helps if the computer itself is compromised.
- **Fernet's parameters.** AES-128 is adequate for this purpose, and CBC is used together with an HMAC (encrypt-then-MAC), which avoids the classic CBC pitfalls.

## Experiments to try

1. Encrypt `sample_data/sample.csv`, change one character inside a `PG1.` token in a text editor and decrypt: the same generic failure as a wrong key.
2. Decrypt with a key from a different job: same failure.
3. Compare two jobs on the same file: different keys, different ciphertext. Inside one job, two equal values also get different Fernet, RSA and S-AES tokens.
4. Encrypt a column with Monoalphabetic and another with Vigenère, then look at repeated values such as the city: the same city gives the same text inside one file. Count letters to start a frequency attack.
5. Take an S-AES token and its plaintext and try all 65,536 keys in a short script: the key comes out in well under a second.
6. Change one character of an RSA token: decryption fails. Change one letter of a Vigenère token: it decrypts to a different value without an error.
7. Open the History page in a fresh tab: it stays locked until Windows Hello, the phone lock or the password confirms it is you. Leave the page and come back: it is locked again.
