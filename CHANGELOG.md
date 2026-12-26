# Changelog

All notable changes to **SubHunter (刺客猎手)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **In-App WebView Guard Banner**: Detects WeChat (`MicroMessenger`), Xiaohongshu (`XiaoHongShu`/`xhs`), QQ, Weibo, and Lark in-app browsers (or `?webview=1`), rendering a dismissible bilingual top bar with `··· → Open in Browser / 在浏览器打开` guidance and a 1-click Copy Link button.
- **PWA File Handling API (`file_handlers` + `window.launchQueue`)**: Registered `.csv`, `.xlsx`, and `.zip` file handlers in `manifest.webmanifest` and wired `window.launchQueue` so installed PWA users can open statement files directly with SubHunter.
- **Global `Ctrl+V / Cmd+V` Statement & Tabular Clipboard Paste**: Paste statement files or copied CSV/TSV/semicolon-delimited rows from Excel, Apple Numbers, Google Sheets, or bank web pages (with or without headers) directly into SubHunter for instant local parsing.
- **iPhone Safe-Area & Mobile Bottom Navigation**: Added `viewport-fit=cover`, `100dvh` layout sizing, and a touch-safe mobile bottom navigation bar with `padding-bottom: max(8px, env(safe-area-inset-bottom))`.
- **Security & Hygiene**: Added `.github/workflows/security.yml` (`npm ci && npm audit --audit-level=high`), upgraded `vitest` to `^5.1.2` (0 critical/high advisories), added branded `404.html`, and added this `CHANGELOG.md`.

## [0.3.0] - 2026-12-26

### Added
- **Direct Encrypted `.zip` Unpacker**: Pure-JS local RAM decryption for 6-digit password-protected WeChat Pay and Alipay `.zip` archives supporting both PKWARE ZipCrypto and AES-256 (`@zip.js/zip.js`).
- **Live Zero-Upload Privacy Audit Popover**: Interactive `PerformanceObserver`-backed top-bar audit reporting `Uploaded Bytes: 0 B · External Requests: 0` with an Airplane Mode verification tip.
- **Automatic Browser Language Detection**: Follows `URL ?lang=zh|en → localStorage → navigator.language` precedence.
- **Built-in 3-Step Statement Export Playbook**: Guided export instructions for WeChat Pay, Alipay, and Apple Card / global bank CSVs directly inside the intake rail.
- **Real 390px Mobile UX**: Responsive broadsheet layout with zero horizontal overflow on mobile viewports.
- **Zero-Name-Hijack CLI Tarball**: Official verified GitHub Release `.tgz` distribution runnable via `npx -y --package <release-tgz-url> subhunter ...`.

## [0.2.0] - 2026-12-26

### Added
- **Installable Offline PWA**: Cache-first Service Worker (`sw.js`), Web App Manifest, icons, and native install prompt modal.
- **Native WeChat Pay `.xlsx` Parser**: Pure-JS ZIP + DEFLATE + XML parser handling Excel serial dates and WeChat metadata preambles without external spreadsheet dependencies.
- **Interactive Custom CSV Column Mapper**: Bind Date, Merchant, Amount, Direction, and Currency columns for arbitrary bank CSV exports.
- **Annual Category Breakdown Chart**: Interactive spending and killed-savings distribution chart with cross-filtering.

## [0.1.0] - 2026-12-26

### Added
- **Local-First Offline Subscription Assassin & Stealth Price-Hike Radar**: Deterministic TypeScript financial time-series engine running 100% in browser RAM or Node CLI.
- **4 High-Risk Trap Detectors**: Trial-to-Paid Traps, Stealth Price Hikes, Cross-Platform Duplicate Billing, and Silent Micro-Debit Clusters.
- **Multi-Platform Statement Parsers**: WeChat Pay CSV, Alipay GB18030/GBK CSV, Chase, Amex, Apple Card, Revolut, Wise, and Monzo.
- **Deterministic Deduplication**: Cancels internal wallet transfers, credit-card repayments, and ±14-day reversed refunds with a transparent Dedup Drawer.
- **Offline Exporters & Cancellation Playbooks**: 1-click cancellation guides, 12-month Recurrence Heatmap, Renewal Radar, Privacy-Redacted Share Card PNG (4:5 & 16:9), Markdown, CSV, JSON, and RFC-5545 `.ics` calendar export.
