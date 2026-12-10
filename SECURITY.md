# Security policy

## Supported versions

Security fixes go into the latest `1.x` release.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Use GitHub's private vulnerability reporting: open the **Security** tab of the repository and choose **Report a vulnerability**. Include:

- What you found and where.
- Steps to reproduce, using synthetic data only.
- The impact you expect.

You can expect an acknowledgement within a few days. Please give us a reasonable time to fix the issue before you share details.

## Threat model in short

PrivacyGuard is a **single-user, local tool** with no accounts. Only the key history sits behind a device lock or password.

- Run it on your own computer and keep it bound to `127.0.0.1`. Do not expose port 8000, 5173 or 8080 to a network.
- Encrypted columns are safe only from people who do not have the `.key` file. Send the file and the key through different channels.
- The key history unlock stops someone at the browser. Anyone who can read the `storage` folder can unwrap the saved keys.
- Detection is heuristic. Review the detected columns before you share anything.
- S-AES, Vigenère and monoalphabetic substitution are teaching ciphers. They decrypt with their key but are easy to break; use Fernet or RSA for real data.
- Columns you choose to keep stay in clear, and combinations of them can still identify a person.

The full model, including what is and is not protected, is in [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md).

## What counts as a vulnerability

Examples: a way to read a key or a raw value from a log, error, audit report or API response; a way to get a saved key without unlocking; a path traversal; a way to make decryption reveal why it failed; a bypass of the upload checks; a request that reaches the network at runtime.

Not in scope: attacks that need access to the machine PrivacyGuard runs on, and exposing the service to an untrusted network against the documentation.
