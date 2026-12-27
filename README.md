<div align="center">

<img src="docs/assets/social-preview.png" alt="SubHunter — Offline Subscription Assassin & Stealth Price-Hike Radar" width="100%" />

# SubHunter (刺客猎手)

**100% Local-First Offline Subscription Assassin & Stealth Price-Hike Hunter for Encrypted WeChat Pay / Alipay (`.zip`, `.xlsx` & `.csv`) & Global Bank/Credit-Card CSVs.**

*Installable Offline PWA · Direct Encrypted `.zip` Unpacker · Browser network activity · Zero Bank Passwords · Pure Deterministic TypeScript*

[![Live Offline PWA](https://img.shields.io/badge/Live_Offline_PWA-GitHub_Pages-0C0C0E?style=flat-square)](https://xixihhhh.github.io/subhunter/)
[![CI](https://img.shields.io/github/actions/workflow/status/xixihhhh/subhunter/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/xixihhhh/subhunter/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/subhunter?style=flat-square&color=DC2626)](https://github.com/xixihhhh/subhunter/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D?style=flat-square)](LICENSE)

[**Launch Offline PWA →**](https://xixihhhh.github.io/subhunter/) &nbsp;·&nbsp; [**简体中文文档 (README.zh-CN.md)**](README.zh-CN.md) &nbsp;·&nbsp; [**CLI Quickstart**](#cli-usage) &nbsp;·&nbsp; [**llms.txt**](docs/llms.txt)

</div>

---

## Live Interactive Walkthrough

<img src="docs/assets/demo.gif" alt="SubHunter v0.2.0 Live Offline Demo — Catching Red Assassin Traps, Marking Killed Savings, Annual Category Breakdown & Redacted Share Card" width="100%" />

---

## Statement presets and calendar export in v0.5.0

| CSV preset | Recognized fields and behavior |
| --- | --- |
| China Merchants Bank (CMB) | Debit statements with signed amounts and counterparty details, or credit-card statements with transaction/posting dates, RMB amounts and card suffix. Month/day-only dates require a statement period. |
| ICBC | Separate debit and credit columns or signed amounts, compact transaction date/time and booked currency. The booked amount takes priority over foreign purchase amounts. |
| [PayPal Activity Download](https://developer.paypal.com/reports/activity-download/) | Date, Time, Time Zone, Name, Type, Status, Currency, Gross and Net. Prefers Gross, skips pending and denied entries and matches refund references. |

Chinese exports support UTF-8, GBK/GB18030 and quoted thousands separators. The [fixtures](./tests/fixtures) use synthetic names, amounts and references. Historical reports use the end of the statement period. In **Renewals**, the calendar projects the next occurrence from today and excludes subscriptions you marked as cancelled. Choose all, annual and trial conversions, flagged items or a single entry. Import the downloaded [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.html) file into your calendar. Each event includes two display alarms, 7 days and 1 day ahead, plus the expected charge and a cancellation step. Calendar applications may apply their own notification settings.

```sh
subhunter scan ./bills --format ics --ics-scope annual-trial --out renewals.ics
subhunter scan ./bills --format ics --ics-scope traps --out flagged.ics
subhunter scan ./bills --format ics --subscription iqiyi --lang zh --out one.ics
```

## What's New in v0.4.0

- **Custom Local Rules Engine (`src/engine/custom-rules.ts` + Rules Drawer `R`)**: Refine any real-world edge-case statement directly in the UI —
  1. **Merge / Alias merchant names** (e.g. map `"APPLE.COM/BILL"` + `"Apple Services"` → `"Apple Services"`);
  2. **Ignore false-positive recurring items** (e.g. weekly lunch or rent);
  3. **Pin / force-mark** any merchant as **Monthly / Quarterly / Yearly** recurring directly from row actions or Transactions Ledger;
  4. Persists automatically in `localStorage` with **1-click Export / Import `subhunter-rules.json`** (100% local, zero cloud).
- **Multi-Currency Consolidated Dashboard + Next-30-Day Renewal Forecast & Full CSV/Markdown Audit Export (`src/engine/currency-export.ts`)**: Normalize `CNY`, `USD`, `EUR`, `HKD`, `JPY`, and `GBP` subscriptions into your chosen base currency using transparent inline-editable **offline FX rates** (zero network fetch), inspect the crisp **"Next 30 Days Upcoming Charges"** ticker strip, and export 1-click **Full Audit CSV** (UTF-8 BOM for Excel) & **Full Markdown Audit Reports**.
- **WebView Guard, PWA File Handling & `Ctrl+V` Spreadsheet Paste**: Built-in WeChat/XHS/QQ/Weibo/Lark WebView banner, `file_handlers` + `window.launchQueue` for `.csv`/`.xlsx`/`.zip`, and global `Ctrl+V / Cmd+V` paste from Excel/Numbers/bank tables.
- **Zero-Name-Hijack Official GitHub Release CLI `.tgz`**: Published at `https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz`.

<details>
<summary>Previous highlights (v0.3.0 & v0.2.0)</summary>

- **Encrypted WeChat Pay & Alipay `.zip` Direct Unpacker**: Drop password-protected `.zip` bill exports directly (`accept=".csv,.txt,.xlsx,.zip"`), enter the 6-digit password in a local RAM modal (supports both **PKWARE ZipCrypto** used by WeChat Pay and **AES-256**), and run the full assassin audit immediately — zero manual unzipping, zero cloud upload.
- **Built-in 3-Step Statement Export Playbook**: Collapsible tap-by-tap export guide right inside the upload zone (EN & ZH) covering **WeChat Pay**, **Alipay**, and **Apple Card / Chase / Bank CSV**.
- The network panel counts cross-origin resources observed by the browser. It cannot measure upload bytes. Files are processed locally.
- **True Offline Installable PWA & Native Pure-JS WeChat Pay `.xlsx` Parser**: Cache-first Service Worker (`sw.js`), pure-JS `.xlsx` parser, interactive Custom CSV Column Mapper, and Annual Category Breakdown Chart.

</details>

---

## Why SubHunter?

Subscription tracking apps like Rocket Money demand your bank login credentials, charge $48–$144/yr themselves, and don't understand Chinese **WeChat Pay (微信支付)** or **Alipay (支付宝)** CSV exports (which use GB18030/GBK encoding, metadata preambles, and `零钱通` / `余额宝` internal transfers).

**SubHunter** runs **100% locally in your browser RAM** (or via Node CLI):

- **Zero network upload** — disconnect your Wi-Fi before dropping your CSVs; every calculation is pure deterministic TypeScript.
- **Zero LLM hallucinations** — no AI guessing your spending; every transfer cancellation, refund match, and price-hike percentage is mathematically verifiable down to the raw CSV row.
- **Bilingual 简体中文 / English UI** with **Alabaster Paper** light mode and **Obsidian** dark mode.

---

## Screenshots

### 1. Live 12-Month Subscription Audit & Price-Hike Radar (WeChat Pay + Alipay · 简体中文)
<img src="docs/assets/subhunter-studio-cn.png" alt="SubHunter CN 12-Month Audit Studio" width="100%" />

### 2. Global Bank Audit (Chase + Apple Card · English)
<img src="docs/assets/subhunter-studio-en.png" alt="SubHunter Global 12-Month Audit Studio" width="100%" />

### 3. 12-Month Recurrence Heatmap (Obsidian Dark Mode) & Redacted Share Card Studio
| 12-Month Recurrence Heatmap (Dark) | Redacted PNG Report Card Studio (4:5 & 16:9) |
| --- | --- |
| <img src="docs/assets/subhunter-heatmap-dark.png" alt="Obsidian Dark Recurrence Heatmap" width="100%" /> | <img src="docs/assets/subhunter-share-card.png" alt="Redacted Share Card Studio" width="100%" /> |

---

## Deterministic Financial Analytics Engine

| Module | What It Does |
| --- | --- |
| **Encrypted `.zip` & Multi-Platform Parsers** (`src/engine/zip-decrypt.ts`, `parsers.ts`, `xlsx-parser.ts`) | Pure-JS encrypted `.zip` unpacker (**PKWARE ZipCrypto & AES-256**), native **WeChat Pay `.xlsx` & `.csv`**, **Alipay** (automatic **GB18030 / GBK / UTF-8 BOM / UTF-16** decoding), **Chase**, **Amex**, **Apple Card**, **Revolut**, **Wise**, **Monzo**, **CMB**, **ICBC**, **PayPal**, plus an interactive **Custom CSV Column Mapper** (`Date / Merchant / Amount / Direction / Currency`). |
| **Transfer & Refund Deduplicator** (`src/engine/dedup.ts`) | Automatically cancels out internal transfers (`银行卡 ↔ 零钱通 / 余额宝 / 理财通`, ACH top-ups), credit card repayments (`信用卡还款`, `花呗还款`, `AUTOMATIC PAYMENT - THANK YOU`), closed orders, AND matches reversed refunds within a configurable **±14 day** window — inspectable side-by-side in the **Dedup Transparency Drawer**. |
| **Time-Series Trap Detector** (`src/engine/detector.ts`) | Groups transactions via a 55+ **Bilingual Merchant Alias Dictionary** (`Apple.com/bill` + `云上贵州` + `iTunes`, `WPS` + `金山办公`, `百度网盘`, `夸克`, `爱奇艺`, `腾讯视频`, `Adobe`, `Netflix`, `Spotify`, `ChatGPT`, `Dropbox`, etc.), detects **Weekly / Monthly / Quarterly / Annual / Micro-Cluster** cadences, and flags **4 high-pain traps**: |
| 1. **Trial-to-Paid Trap** | Catches `¥1 → ¥28` (28×) or `$0.99 → $39.99` (40×) intro-price ambush renewals. |
| 2. **Stealth Price Hike** | Catches silent mid-year hikes ≥10% (configurable), displaying exact `¥15 → ¥25 (+66.7%)` delta and effective month. |
| 3. **Cross-Platform Duplicate** | Catches the same service billed simultaneously across two channels (e.g., Tencent Video on WeChat + Alipay, or Dropbox on Chase + Apple Card) and computes exact wasted annual spend. |
| 4. **Micro-Deduction Clusters** | Catches quiet `免密代扣` small recurring cloud/carrier drains. |
| **1-Click Cancellation Playbooks** (`src/engine/cancel-guides.ts`) | Exact step-by-step cancel paths for WeChat Auto-Renewal, Alipay Password-Free Debit, Apple ID Subscriptions, and 25+ global/CN SaaS portals + interactive **Mark Killed (`已斩杀`)** checkboxes updating the live **"Saved This Year"** counter (`localStorage`). |
| **Multi-Format Exporters** (`src/engine/exporters.ts`, `share-card.ts`) | Export **Privacy-Redacted PNG Report Cards** (`1080×1350` 4:5 & `1200×675` 16:9), **Markdown Audit Report**, **Excel-safe UTF-8 BOM CSV**, **Structured JSON**, and **RFC-5545 `.ics` Renewal Reminder Calendar** (alerts 7 days and 1 day ahead). |

---

## CLI Usage

Audit a folder of bank/wallet statements directly from your terminal using the official verified GitHub Release tarball (the old unscoped npm package was unpublished):

```bash
# Run directly via official GitHub Release tarball (zero-hijack, zero runtime dependencies)
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --lang en --currency USD

# Audit Chinese WeChat (.xlsx or .csv) + Alipay exports in Chinese table view
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./wechat.xlsx ./alipay.csv --lang zh --currency CNY

# Export Markdown, JSON, CSV, or .ICS renewal reminders
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --format markdown --out annual-audit.md
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --format json --out audit.json
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --format ics --out renewals.ics

# Try the built-in 12-month realistic demo bills instantly (zero CSVs required)
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter demo cn --lang zh
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter demo global --currency USD

# Print step-by-step cancellation instructions for any service
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter guides adobe
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter guides wps --lang zh

# Strict mode (exits with code 2 if high-risk traps are found — great for annual audit scripts)
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --strict --min-hike 15 --refund-days 14
```

---

## Keyboard Shortcuts (Web App)

| Key | Action |
| --- | --- |
| `1` / `2` / `3` / `4` / `5` | Switch Assassins Ledger / Categories Chart / Recurrence Heatmap / Upcoming Renewals / All Transactions |
| `/` | Focus search input |
| `T` | Toggle Alabaster Light / Obsidian Dark theme |
| `L` | Toggle 简体中文 / English UI |
| `D` | Open Transfer & Refund Dedup Transparency Drawer |
| `R` | Open Custom Local Rules Drawer (Merge / Ignore / Pin Cycle) |
| `S` | Open Redacted Share Card Studio (PNG) |
| `G` | Open Engine Calibration & Offline FX Rates Drawer |
| `?` | Open Keyboard Shortcuts Reference |

---

## Local Development & Verification

```bash
git clone https://github.com/xixihhhh/subhunter.git
cd subhunter
npm install
npm run typecheck   # Strict TypeScript check
npm test            # Run 87 Vitest unit & CLI integration tests
npm run build       # Build offline Web App (docs/) + standalone CLI (dist/cli.js)
npm run dev         # Start local Vite dev server
```

---

## License

[MIT](LICENSE) © 2026 Xihaha
