# Contributing to SubHunter (刺客猎手)

Thank you for helping make personal subscription auditing transparent, private, and free!

## Development Setup

Requirements: **Node.js 20+** and **npm 10+**.

```bash
git clone https://github.com/xixihhhh/subhunter.git
cd subhunter
npm install
npm run dev        # Start local Vite dev server
npm run typecheck  # Strict TypeScript check
npm test           # Run full Vitest suite
npm run build      # Build offline Web App (docs/) + CLI (dist/cli.js)
```

## High-Impact Contributions

1. **New Bank / Wallet CSV Parsers** (`src/engine/parsers.ts`)
   - Please include an anonymized fixture test in `tests/parsers.test.ts` (never commit real personal account numbers or order IDs!).
2. **Bilingual Merchant Aliases** (`src/engine/merchants.ts`)
   - Add aliases for regional payment processor names (e.g., `云上贵州`, `合合信息`, card descriptor prefixes) with matching unit tests in `tests/detector.test.ts`.
3. **Direct Cancellation Playbooks** (`src/engine/cancel-guides.ts`)
   - Keep steps verified, concise, and bilingual (`stepsEn` + `stepsZh`).

## Pull Request Checklist

- [ ] Strictly local-first — zero telemetry, zero remote API calls with user statement data.
- [ ] `npm run typecheck` passes with 0 errors.
- [ ] `npm test` passes with new unit tests covering your change.
- [ ] `npm run build` succeeds cleanly for both Web (`docs/`) and CLI (`dist/cli.js`).
- [ ] UI changes support both **简体中文** and **English**, as well as **Alabaster Light** and **Obsidian Dark** themes.
