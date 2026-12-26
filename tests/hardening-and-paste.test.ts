import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  analyzeStatements,
  createDefaultConfig,
  detectInAppWebView,
  detectTabularDelimiter,
  extractStatementFilesFromClipboard,
  isEditableEventTarget,
  parsePastedTabularText,
  registerLaunchQueueConsumer,
  type LaunchParamsLike,
} from '../src/engine/index';

describe('In-App WebView Guard Detection (WeChat / XHS / QQ / Weibo / Lark)', () => {
  it('detects all required in-app WebView User-Agents and ?webview=1 override', () => {
    const wechat = detectInAppWebView(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) MicroMessenger/8.0.50',
      ''
    );
    expect(wechat.isInAppWebView).toBe(true);
    expect(wechat.appId).toBe('wechat');

    const xhs1 = detectInAppWebView('Mozilla/5.0 XiaoHongShu/8.42.0', '');
    expect(xhs1.isInAppWebView).toBe(true);
    expect(xhs1.appId).toBe('xhs');

    const xhs2 = detectInAppWebView('Mozilla/5.0 xhsWebView/2.1', '');
    expect(xhs2.isInAppWebView).toBe(true);
    expect(xhs2.appId).toBe('xhs');

    const qq = detectInAppWebView('Mozilla/5.0 QQ/9.0.85 NetType/WIFI', '');
    expect(qq.isInAppWebView).toBe(true);
    expect(qq.appId).toBe('qq');

    const weibo = detectInAppWebView('Mozilla/5.0 Weibo (iPhone16,2__weibo__14.8)', '');
    expect(weibo.isInAppWebView).toBe(true);
    expect(weibo.appId).toBe('weibo');

    const lark = detectInAppWebView('Mozilla/5.0 Lark/7.20.0 Chrome/126.0', '');
    expect(lark.isInAppWebView).toBe(true);
    expect(lark.appId).toBe('lark');

    const queryForced = detectInAppWebView(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0 Safari/537.36',
      '?lang=zh&webview=1'
    );
    expect(queryForced.isInAppWebView).toBe(true);
    expect(queryForced.forcedByQuery).toBe(true);
    expect(queryForced.appId).toBe('generic');

    const normal = detectInAppWebView(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      '?lang=en'
    );
    expect(normal.isInAppWebView).toBe(false);
    expect(normal.appId).toBeNull();
  });
});

describe('PWA window.launchQueue consumer', () => {
  it('registers consumer and resolves FileSystemFileHandle entries cleanly', async () => {
    let capturedConsumer: ((params: LaunchParamsLike) => void | Promise<void>) | null = null;
    const onFiles = vi.fn();

    const registered = registerLaunchQueueConsumer(onFiles, {
      launchQueue: {
        setConsumer(fn) {
          capturedConsumer = fn;
        },
      },
    });
    expect(registered).toBe(true);
    expect(capturedConsumer).not.toBeNull();

    const sampleFile = new File(['Date,Merchant,Amount\n2025-07-01,Netflix,-15.99'], 'chase.csv', {
      type: 'text/csv',
    });

    await capturedConsumer!({
      files: [
        { kind: 'file', getFile: async () => sampleFile },
        { kind: 'directory' },
        {
          kind: 'file',
          getFile: async () => {
            throw new Error('denied');
          },
        },
      ],
    });

    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(onFiles).toHaveBeenCalledWith([sampleFile]);
    expect(registerLaunchQueueConsumer(onFiles, {})).toBe(false);
  });
});

describe('Global Ctrl+V / Cmd+V Clipboard Statement & Tabular Paste', () => {
  it('skips editable elements and extracts only statement files from clipboardData', () => {
    expect(isEditableEventTarget({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isEditableEventTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isEditableEventTarget({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableEventTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)
    ).toBe(true);
    expect(isEditableEventTarget({ tagName: 'BODY' } as unknown as EventTarget)).toBe(false);

    const csvFile = new File(['a,b,c'], 'alipay.csv', { type: 'text/csv' });
    const zipFile = new File([new Uint8Array([0x50, 0x4b])], 'wechat.zip', {
      type: 'application/zip',
    });
    const pngFile = new File([new Uint8Array([0x89, 0x50])], 'screenshot.png', {
      type: 'image/png',
    });

    const extracted = extractStatementFilesFromClipboard({
      items: [
        { kind: 'file', type: 'text/csv', getAsFile: () => csvFile },
        { kind: 'file', type: 'application/zip', getAsFile: () => zipFile },
        { kind: 'file', type: 'image/png', getAsFile: () => pngFile },
      ],
    });
    expect(extracted).toEqual([csvFile, zipFile]);
  });

  it('parses WeChat Pay TSV rows copied directly from Excel/Numbers and detects trial-to-paid trap', () => {
    const wechatTsv = [
      '交易时间\t交易类型\t交易对方\t商品\t收/支\t金额(元)\t支付方式\t当前状态',
      '2025-06-05 09:00:00\t商户消费\t珠海金山办公软件有限公司\tWPS超级会员连续包月\t支出\t¥1.00\t零钱\t支付成功',
      '2025-07-05 09:00:00\t商户消费\t珠海金山办公软件有限公司\tWPS超级会员连续包月\t支出\t¥28.00\t零钱\t支付成功',
      '2025-08-05 09:00:00\t商户消费\t珠海金山办公软件有限公司\tWPS超级会员连续包月\t支出\t¥28.00\t零钱\t支付成功',
      '2025-09-05 09:00:00\t商户消费\t珠海金山办公软件有限公司\tWPS超级会员连续包月\t支出\t¥28.00\t零钱\t支付成功',
    ].join('\n');

    expect(detectTabularDelimiter(wechatTsv)).toBe('tsv');
    const pasted = parsePastedTabularText(wechatTsv, { baseCurrency: 'CNY' });
    expect(pasted.ok).toBe(true);
    expect(pasted.delimiter).toBe('tsv');
    expect(pasted.inferredHeader).toBe(false);
    expect(pasted.rowCount).toBe(4);
    expect(pasted.statement).toBeDefined();

    const { report } = analyzeStatements([pasted.statement!], createDefaultConfig('CNY'));
    expect(report.assassins).toHaveLength(1);
    expect(report.trapCounts.trial_to_paid).toBe(1);
  });

  it('parses headerless TSV rows copied from bank web tables (both signed USD and positive CNY)', () => {
    const signedBankTsv = [
      '2025-05-12\tNetflix.com\t-$15.49',
      '2025-06-12\tNetflix.com\t-$15.49',
      '2025-07-12\tNetflix.com\t-$22.99',
      '2025-08-12\tNetflix.com\t-$22.99',
    ].join('\n');

    const resUsd = parsePastedTabularText(signedBankTsv, { baseCurrency: 'USD' });
    expect(resUsd.ok).toBe(true);
    expect(resUsd.delimiter).toBe('tsv');
    expect(resUsd.inferredHeader).toBe(true);
    expect(resUsd.rowCount).toBe(4);

    const { report: usdReport } = analyzeStatements([resUsd.statement!], createDefaultConfig('USD'));
    expect(usdReport.assassins).toHaveLength(1);
    expect(usdReport.trapCounts.stealth_price_hike).toBe(1);

    const positiveCnTsv = [
      '2025-06-08\t北京爱奇艺科技有限公司\t¥15.00',
      '2025-07-08\t北京爱奇艺科技有限公司\t¥15.00',
      '2025-08-08\t北京爱奇艺科技有限公司\t¥25.00',
      '2025-09-08\t北京爱奇艺科技有限公司\t¥25.00',
    ].join('\n');

    const resCny = parsePastedTabularText(positiveCnTsv, { baseCurrency: 'CNY' });
    expect(resCny.ok).toBe(true);
    expect(resCny.inferredHeader).toBe(true);
    expect(resCny.rowCount).toBe(4);

    const { report: cnyReport } = analyzeStatements([resCny.statement!], createDefaultConfig('CNY'));
    expect(cnyReport.assassins).toHaveLength(1);
    expect(cnyReport.trapCounts.stealth_price_hike).toBe(1);
  });

  it('parses semicolon-delimited CSV and safely rejects non-tabular plain text', () => {
    const semiCsv = [
      'Date;Merchant;Amount',
      '2025-06-01;Spotify;-10.99',
      '2025-07-01;Spotify;-10.99',
      '2025-08-01;Spotify;-10.99',
    ].join('\n');

    const semiRes = parsePastedTabularText(semiCsv, { baseCurrency: 'EUR' });
    expect(semiRes.ok).toBe(true);
    expect(semiRes.delimiter).toBe('semicolon');
    expect(semiRes.rowCount).toBe(3);

    const prose = parsePastedTabularText('https://xixihhhh.github.io/subhunter/');
    expect(prose.ok).toBe(false);
    expect(prose.reason).toBe('not_tabular');

    const empty = parsePastedTabularText('   \n  ');
    expect(empty.ok).toBe(false);
    expect(empty.reason).toBe('empty');
  });
});

describe('PWA Manifest, Safe-Area, 404 & Service Worker Precaching Integrity', () => {
  it('declares file_handlers (.csv, .xlsx, .zip), viewport-fit=cover, 404.html, and complete SW precache', () => {
    const root = process.cwd();
    const manifest = JSON.parse(
      readFileSync(resolve(root, 'public/manifest.webmanifest'), 'utf8')
    ) as {
      file_handlers?: Array<{ action: string; accept: Record<string, string[]> }>;
    };

    expect(manifest.file_handlers).toBeDefined();
    expect(manifest.file_handlers!.length).toBeGreaterThan(0);
    const allExts = Object.values(manifest.file_handlers![0].accept).flat();
    expect(allExts).toEqual(expect.arrayContaining(['.csv', '.xlsx', '.zip']));

    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    expect(html).toContain('viewport-fit=cover');

    expect(existsSync(resolve(root, 'public/404.html'))).toBe(true);
    expect(existsSync(resolve(root, 'CHANGELOG.md'))).toBe(true);

    const sw = readFileSync(resolve(root, 'public/sw.js'), 'utf8');
    const bundleDir = resolve(root, 'docs/bundle');
    if (existsSync(bundleDir)) {
      const emitted = readdirSync(bundleDir).filter((f) => /\.(js|css)$/.test(f));
      expect(emitted.length).toBeGreaterThan(0);
      for (const file of emitted) {
        expect(sw).toContain(`./bundle/${file}`);
      }
      const assetMatches = Array.from(sw.matchAll(/'(\.\/[^']+)'/g)).map((m) => m[1]);
      expect(assetMatches.length).toBeGreaterThan(0);
      for (const rel of assetMatches) {
        if (rel === './') continue;
        expect(existsSync(resolve(root, 'docs', rel.slice(2)))).toBe(true);
      }
    }
  });
});
