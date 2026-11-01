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

PrivacyGuard is a **single-user, local tool** with no authentication.

- Run it on your own computer and keep it bound to `127.0.0.1`. Do not expose port 8000, 5173 or 8080 to a network.
- Encryption protects the `.pguard` file only against people who do not have the `.key` file. Send them through different channels.
- Detection is heuristic. Review the detected columns before you share anything.
- Generalization and masking lower risk but are not a formal anonymity guarantee.
- Decryption restores the protected dataset, not the original.

The full model, including what is and is not protected, is in [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md).

## What counts as a vulnerability

Examples: a way to read a key or a raw value from a log, error, audit report or API response; a path traversal; a way to make decryption reveal why it failed; a bypass of the upload checks; a request that reaches the network at runtime.

Not in scope: attacks that need access to the machine PrivacyGuard runs on, and exposing the service to an untrusted network against the documentation.
