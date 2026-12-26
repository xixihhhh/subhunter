<div align="center">

<img src="docs/assets/social-preview.png" alt="SubHunter — Offline Subscription Assassin & Stealth Price-Hike Radar" width="100%" />

# SubHunter (刺客猎手)

**100% Local-First Offline Subscription Assassin & Stealth Price-Hike Hunter for WeChat Pay (`.xlsx` & `.csv`), Alipay & Global Bank/Credit-Card CSVs.**

*Installable Offline PWA · Zero Bank Passwords · Zero Cloud Upload · Pure Deterministic TypeScript · Open-Source Local Rocket Money Alternative*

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

## What's New in v0.2.0

- **True Offline Installable PWA**: Cache-first Service Worker (`sw.js`), Web App Manifest (`manifest.webmanifest`), bespoke icons, and one-click **"Install Offline App"** header trigger — audit statements even in airplane mode.
- **Native Pure-JS WeChat Pay `.xlsx` Parser**: Zero external dependencies! Built-in pure-JS ZIP + RFC-1951 DEFLATE + OOXML XML + Excel serial date parser (`src/engine/xlsx-parser.ts`) works identically in Browser RAM and Node CLI (`accept=".csv,.txt,.xlsx"`).
- **Interactive Custom CSV Column Mapper**: Preview sample rows with color-coded column role badges and bind `Date / Merchant / Amount / Direction (optional) / Currency (optional)` for any bank CSV worldwide.
- **Annual Category Breakdown Chart**: Swiss-editorial segmented allocation ribbon + interactive horizontal bars showing annual/monthly spend, trap density, live forest-green killed savings, and click-to-filter drilldowns.
- **SEO & AI Discovery Kit**: Open Graph & Twitter Cards, `SoftwareApplication` JSON-LD schema, `robots.txt`, `sitemap.xml`, and `llms.txt`.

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
| **Multi-Platform Parsers** (`src/engine/parsers.ts`, `xlsx-parser.ts`) | Native pure-JS **WeChat Pay `.xlsx` & `.csv`** parser (zero-dep ZIP + DEFLATE + XML + Excel serial dates), **Alipay** (modern & classic, automatic **GB18030 / GBK / UTF-8 BOM / UTF-16** decoding), **Chase**, **Amex**, **Apple Card**, **Revolut**, **Wise**, **Monzo**, plus an interactive **Custom CSV Column Mapper** (`Date / Merchant / Amount / Direction / Currency`). |
| **Transfer & Refund Deduplicator** (`src/engine/dedup.ts`) | Automatically cancels out internal transfers (`银行卡 ↔ 零钱通 / 余额宝 / 理财通`, ACH top-ups), credit card repayments (`信用卡还款`, `花呗还款`, `AUTOMATIC PAYMENT - THANK YOU`), closed orders, AND matches reversed refunds within a configurable **±14 day** window — inspectable side-by-side in the **Dedup Transparency Drawer**. |
| **Time-Series Trap Detector** (`src/engine/detector.ts`) | Groups transactions via a 55+ **Bilingual Merchant Alias Dictionary** (`Apple.com/bill` + `云上贵州` + `iTunes`, `WPS` + `金山办公`, `百度网盘`, `夸克`, `爱奇艺`, `腾讯视频`, `Adobe`, `Netflix`, `Spotify`, `ChatGPT`, `Dropbox`, etc.), detects **Weekly / Monthly / Quarterly / Annual / Micro-Cluster** cadences, and flags **4 high-pain traps**: |
| 1. **Trial-to-Paid Trap** | Catches `¥1 → ¥28` (28×) or `$0.99 → $39.99` (40×) intro-price ambush renewals. |
| 2. **Stealth Price Hike** | Catches silent mid-year hikes ≥10% (configurable), displaying exact `¥15 → ¥25 (+66.7%)` delta and effective month. |
| 3. **Cross-Platform Duplicate** | Catches the same service billed simultaneously across two channels (e.g., Tencent Video on WeChat + Alipay, or Dropbox on Chase + Apple Card) and computes exact wasted annual spend. |
| 4. **Micro-Deduction Clusters** | Catches quiet `免密代扣` small recurring cloud/carrier drains. |
| **1-Click Cancellation Playbooks** (`src/engine/cancel-guides.ts`) | Exact step-by-step cancel paths for WeChat Auto-Renewal, Alipay Password-Free Debit, Apple ID Subscriptions, and 25+ global/CN SaaS portals + interactive **Mark Killed (`已斩杀`)** checkboxes updating the live **"Saved This Year"** counter (`localStorage`). |
| **Multi-Format Exporters** (`src/engine/exporters.ts`, `share-card.ts`) | Export **Privacy-Redacted PNG Report Cards** (`1080×1350` 4:5 & `1200×675` 16:9), **Markdown Audit Report**, **Excel-safe UTF-8 BOM CSV**, **Structured JSON**, and **RFC-5545 `.ics` Renewal Reminder Calendar** (3-day advance alerts). |

---

## CLI Usage

Audit a folder of bank/wallet CSVs directly from your terminal:

```bash
# Run directly from a cloned repo or published package
npx subhunter scan ./bills/ --lang en --currency USD

# Audit Chinese WeChat (.xlsx or .csv) + Alipay exports in Chinese table view
npx subhunter scan ./wechat.xlsx ./alipay.csv --lang zh --currency CNY

# Export Markdown, JSON, CSV, or .ICS renewal reminders
npx subhunter scan ./bills/ --format markdown --out annual-audit.md
npx subhunter scan ./bills/ --format json --out audit.json
npx subhunter scan ./bills/ --format ics --out renewals.ics

# Try the built-in 12-month realistic demo bills instantly (zero CSVs required)
npx subhunter demo cn --lang zh
npx subhunter demo global --currency USD

# Print step-by-step cancellation instructions for any service
npx subhunter guides adobe
npx subhunter guides wps --lang zh

# Strict mode (exits with code 2 if high-risk traps are found — great for annual audit scripts)
npx subhunter scan ./bills/ --strict --min-hike 15 --refund-days 14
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
npm test            # Run 65 Vitest unit & CLI integration tests
npm run build       # Build offline Web App (docs/) + standalone CLI (dist/cli.js)
npm run dev         # Start local Vite dev server
```

---

## License

[MIT](LICENSE) © 2026 Xihaha
