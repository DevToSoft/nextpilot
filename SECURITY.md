# Security Policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Email security@nextpilot.dev with a description and reproduction steps. We will acknowledge within 72 hours and aim to ship a fix within 30 days for high-severity issues.

## Security assumptions

- Client-side permission checks are **not** a security boundary. Server-side authorization is authoritative.
- NextPilot will never log passwords, tokens, or secrets.
- Sensitive credentials must never be persisted in unsafe client storage.
- No source code, secrets, or private data is sent to AI providers without explicit developer configuration.

## Supported versions

| Version | Supported |
| --- | --- |
| 0.x (active development) | Yes |
| < 0.1 | No |
