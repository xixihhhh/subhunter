# Security Policy

## Privacy & Local-First Guarantee

SubHunter (`刺客猎手`) is engineered to audit sensitive personal financial CSV exports **100% locally**:

- **Zero Network Upload**: Neither the browser Web App nor the Node CLI makes outbound network calls with your transaction data. All parsing (including GB18030/GBK decoding), deduplication, cadence detection, and PNG report rendering execute exclusively inside local RAM.
- **Zero Bank Passwords or OAuth Tokens**: SubHunter never requests Plaid tokens, bank credentials, WeChat/Alipay login cookies, or third-party aggregator keys.
- **Pure Deterministic TypeScript**: Zero LLM APIs are invoked; every dollar/yuan calculation is verifiable in plain TypeScript source code.

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.1.x` | Yes       |

## Reporting a Vulnerability

If you discover a security or privacy issue (for example, an unintended network leak, XSS vector in CSV rendering, or CSV formula injection in exports), please report it privately via **GitHub Security Advisories** (`Security` tab → `Report a vulnerability`) rather than opening a public issue.

We will acknowledge reports within 48 hours and aim to release a fix promptly once verified.
