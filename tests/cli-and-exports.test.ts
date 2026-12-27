import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/index';
import {
  analyzeStatements,
  buildCnDemoFiles,
  createDefaultConfig,
  exportAssassinsCsv,
  exportAuditJson,
  exportAuditMarkdown,
  exportRenewalsIcs,
  getCancelGuide,
  listAllCancelPlaybooks,
} from '../src/engine/index';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Exporters & Cancellation Playbooks', () => {
  it('exports valid JSON report reflecting killed assassins & savings', () => {
    const { report } = analyzeStatements(buildCnDemoFiles(), createDefaultConfig('CNY'));
    const firstId = report.assassins[0].id;
    const json = exportAuditJson(report, new Set([firstId]));
    const parsed = JSON.parse(json);

    expect(parsed.tool).toBe('SubHunter');
    expect(parsed.summary.killedCount).toBe(1);
    expect(parsed.summary.savedAnnualBase).toBe(report.assassins[0].annualizedDrainBase);
    expect(parsed.assassins[0].killed).toBe(true);
  });

  it('exports Excel-safe UTF-8 BOM CSV in both Chinese and English', () => {
    const { report } = analyzeStatements(buildCnDemoFiles(), createDefaultConfig('CNY'));
    const csvZh = exportAssassinsCsv(report, 'zh');
    expect(csvZh.startsWith('\uFEFF商户名称,')).toBe(true);
    expect(csvZh).toContain('爱奇艺');

    const csvEn = exportAssassinsCsv(report, 'en');
    expect(csvEn.startsWith('\uFEFFMerchant,')).toBe(true);
    expect(csvEn).toContain('iQIYI');
  });

  it('exports rich bilingual Markdown audit reports with cancellation playbooks', () => {
    const { report } = analyzeStatements(buildCnDemoFiles(), createDefaultConfig('CNY'));
    const mdZh = exportAuditMarkdown(report, 'zh');
    expect(mdZh).toContain('# SubHunter 刺客猎手');
    expect(mdZh).toContain('## 退订行动指南');
    expect(mdZh).toContain('爱奇艺');

    const mdEn = exportAuditMarkdown(report, 'en');
    expect(mdEn).toContain('# SubHunter · Offline Subscription Audit Report');
    expect(mdEn).toContain('## Cancellation Playbooks');
  });

  it('exports valid RFC 5545 .ICS renewal calendar skipping killed items', () => {
    const { report } = analyzeStatements(buildCnDemoFiles(), createDefaultConfig('CNY'));
    const killed = new Set([report.upcomingRenewals[0].assassinId]);
    const ics = exportRenewalsIcs(report, 'en', killed);

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('TRIGGER:-P7D');
    expect(ics).toContain('TRIGGER:-P1D');
    expect(ics).not.toContain('TRIGGER:-P3D');
    const eventCount = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
    expect(eventCount).toBe(report.upcomingRenewals.length - 1);
  });

  it('provides step-by-step cancellation guides for CN, Apple, Global SaaS, and unknown fallbacks', () => {
    expect(listAllCancelPlaybooks().length).toBeGreaterThanOrEqual(20);
    expect(getCancelGuide('adobe', ['chase']).cancelUrl).toContain('account.adobe.com');
    expect(getCancelGuide('wps', ['wechat']).stepsZh.join(' ')).toContain('自动续费');
    expect(getCancelGuide('unknown_shop', ['wechat']).stepsZh.join(' ')).toContain('关闭扣费服务');
    expect(getCancelGuide('unknown_shop', ['alipay']).stepsZh.join(' ')).toContain('免密支付');
    expect(getCancelGuide('unknown_shop', ['wechat', 'alipay']).channelTitleEn).toContain('WeChat Pay + Alipay');
  });
});

describe('SubHunter CLI (`subhunter scan / demo / guides`)', () => {
  it('prints version and help cleanly', () => {
    expect(runCli(['--version']).stdout).toContain('subhunter v0.5.0');
    const help = runCli(['--help']).stdout;
    expect(help).toContain('subhunter scan');
    expect(help).toContain('https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz');
    expect(help).not.toContain('npx subhunter');
  });

  it('runs `subhunter demo cn --lang zh --no-color` table report', () => {
    const res = runCli(['demo', 'cn', '--lang', 'zh', '--no-color']);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain('SUBHUNTER 刺客猎手');
    expect(res.stdout).toContain('爱奇艺');
    expect(res.stdout).toContain('WPS');
    expect(res.stdout).toContain('[TRAP]');
  });

  it('runs `subhunter demo global --currency USD --format json` and outputs valid JSON', () => {
    const res = runCli(['demo', 'global', '--currency', 'USD', '--format', 'json']);
    expect(res.exitCode).toBe(0);
    const data = JSON.parse(res.stdout);
    expect(data.baseCurrency).toBe('USD');
    expect(data.summary.trapCounts.stealth_price_hike).toBe(3);
    expect(data.summary.trapCounts.cross_platform_duplicate).toBe(1);
  });

  it('scans a real directory of CSV files on disk and writes --out markdown file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'subhunter-cli-'));
    tempDirs.push(dir);
    const sampleFiles = buildCnDemoFiles();
    for (const f of sampleFiles) {
      writeFileSync(join(dir, f.name), String(f.content), 'utf-8');
    }

    const outPath = join(dir, 'audit.md');
    const res = runCli(['scan', dir, '--lang', 'zh', '--currency', 'CNY', '--format', 'markdown', '--out', outPath]);
    expect(res.exitCode).toBe(0);
    const written = readFileSync(outPath, 'utf-8');
    expect(written).toContain('SubHunter 刺客猎手');
    expect(written).toContain('腾讯视频');
  });

  it('returns exit code 2 under --strict when traps are present', () => {
    const res = runCli(['demo', 'cn', '--strict', '--no-color']);
    expect(res.exitCode).toBe(2);
  });

  it('prints cancellation playbooks via `subhunter guides`', () => {
    const res = runCli(['guides', 'adobe', '--lang', 'en']);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain('account.adobe.com/plans');
  });

  it('returns clear error exit code 1 when scanning missing path or no args', () => {
    expect(runCli(['scan']).exitCode).toBe(1);
    expect(runCli(['scan', '/path/that/does/not/exist-subhunter']).exitCode).toBe(1);
  });
});
