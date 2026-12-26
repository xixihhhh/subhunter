import { formatMoney } from './fx';
import type { AuditReport, SubscriptionAssassin, UiLang } from './types';

export type ShareCardRatio = '4:5' | '16:9';
export type ShareCardTheme = 'light' | 'dark';

export interface ShareCardOptions {
  ratio: ShareCardRatio;
  theme: ShareCardTheme;
  lang: UiLang;
  killedIds: Set<string>;
  redactApproximateAmounts: boolean;
  maskMerchantNames: boolean;
}

interface Palette {
  bg: string;
  card: string;
  sub: string;
  ink: string;
  secondary: string;
  muted: string;
  hairline: string;
  strongLine: string;
  vermilion: string;
  vermilionSoft: string;
  forest: string;
  forestSoft: string;
}

function getPalette(theme: ShareCardTheme): Palette {
  if (theme === 'dark') {
    return {
      bg: '#09090B',
      card: '#111114',
      sub: '#18181C',
      ink: '#F5F4F0',
      secondary: '#B4B2AA',
      muted: '#71717A',
      hairline: '#242429',
      strongLine: '#3F3F46',
      vermilion: '#EF4444',
      vermilionSoft: 'rgba(239, 68, 68, 0.14)',
      forest: '#22C55E',
      forestSoft: 'rgba(34, 197, 94, 0.14)',
    };
  }
  return {
    bg: '#F7F6F2',
    card: '#FFFFFF',
    sub: '#F0EEE7',
    ink: '#0C0C0E',
    secondary: '#4A4945',
    muted: '#78756E',
    hairline: '#E2DFD7',
    strongLine: '#0C0C0E',
    vermilion: '#DC2626',
    vermilionSoft: '#FEF2F2',
    forest: '#15803D',
    forestSoft: '#F0FDF4',
  };
}

function maskMerchantLabel(a: SubscriptionAssassin, index: number, lang: UiLang, mask: boolean): string {
  const raw = lang === 'zh' ? a.merchantNameZh : a.merchantNameEn;
  if (!mask) return raw;
  const catMapZh: Record<string, string> = {
    streaming: '视频流媒体',
    cloud: '云盘/存储',
    productivity: '办公软件',
    ai_dev: 'AI / 开发工具',
    music_audio: '音乐音频',
    membership_shopping: '电商会员',
    news_reading: '阅读资讯',
    fitness_life: '运动生活',
    telecom_utility: '运营商增值',
    finance_security: '安全工具',
    other: '订阅服务',
  };
  const catMapEn: Record<string, string> = {
    streaming: 'Streaming App',
    cloud: 'Cloud Storage',
    productivity: 'Productivity App',
    ai_dev: 'AI / Dev Tool',
    music_audio: 'Music Service',
    membership_shopping: 'Shopping VIP',
    news_reading: 'News / Reading',
    fitness_life: 'Fitness Club',
    telecom_utility: 'Carrier Add-on',
    finance_security: 'Security Tool',
    other: 'Subscription',
  };
  const label = lang === 'zh' ? catMapZh[a.category] ?? '订阅服务' : catMapEn[a.category] ?? 'Subscription';
  return `${label} #${String(index + 1).padStart(2, '0')}`;
}

function drawCrosshairMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ink: string, vermilion: string) {
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(2, r * 0.12);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([r * 0.16, r * 0.16]);
  ctx.lineWidth = Math.max(1.2, r * 0.07);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.lineWidth = Math.max(2, r * 0.12);
  const arm = r * 1.32;
  const inner = r * 0.78;
  ctx.beginPath();
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy - inner);
  ctx.moveTo(cx, cy + inner);
  ctx.lineTo(cx, cy + arm);
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx - inner, cy);
  ctx.moveTo(cx + inner, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.stroke();

  ctx.fillStyle = vermilion;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 2 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

/**
 * Renders a 2026 Swiss Financial Broadsheet "Assassin Report Card" directly onto a Canvas.
 * Supports 1080x1350 (4:5 Xiaohongshu / IG) and 1200x675 (16:9 X / Weibo).
 */
export function renderShareCardToCanvas(
  canvas: HTMLCanvasElement,
  report: AuditReport,
  options: ShareCardOptions
): void {
  const isVertical = options.ratio === '4:5';
  const width = isVertical ? 1080 : 1200;
  const height = isVertical ? 1350 : 675;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const p = getPalette(options.theme);
  const isZh = options.lang === 'zh';
  const cur = report.baseCurrency;
  const approx = options.redactApproximateAmounts;

  const savedAnnual = report.assassins
    .filter((a) => options.killedIds.has(a.id))
    .reduce((acc, a) => acc + a.annualizedDrainBase, 0);
  const killedCount = report.assassins.filter((a) => options.killedIds.has(a.id)).length;
  const totalTraps =
    report.trapCounts.trial_to_paid +
    report.trapCounts.stealth_price_hike +
    report.trapCounts.cross_platform_duplicate +
    report.trapCounts.micro_deduction_cluster;

  const serif = 'Georgia, "Times New Roman", "Songti SC", serif';
  const sans = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif';
  const mono = '"SF Mono", ui-monospace, Menlo, Consolas, monospace';

  // Background paper
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural outer margin frame
  const pad = isVertical ? 64 : 48;
  ctx.strokeStyle = p.hairline;
  ctx.lineWidth = 2;
  ctx.strokeRect(pad / 2, pad / 2, width - pad, height - pad);

  // === MASTHEAD ===
  const mastY = pad + (isVertical ? 14 : 6);
  drawCrosshairMark(ctx, pad + 20, mastY + 18, 15, p.ink, p.vermilion);

  ctx.fillStyle = p.ink;
  ctx.font = `700 ${isVertical ? 28 : 24}px ${sans}`;
  ctx.fillText('SUBHUNTER', pad + 52, mastY + 26);

  ctx.fillStyle = p.muted;
  ctx.font = `500 ${isVertical ? 18 : 15}px ${mono}`;
  const editionStr = isZh ? '刺客猎手 · 年度订阅审计战报' : 'OFFLINE SUBSCRIPTION AUDIT DISPATCH';
  ctx.fillText(editionStr, pad + (isVertical ? 236 : 210), mastY + 25);

  const periodStr = `${report.dateRange.start.slice(0, 7)} — ${report.dateRange.end.slice(0, 7)}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = p.secondary;
  ctx.font = `600 ${isVertical ? 18 : 15}px ${mono}`;
  ctx.fillText(periodStr, width - pad, mastY + 25);
  ctx.textAlign = 'left';

  // Double broadsheet rule
  const ruleY = mastY + 48;
  ctx.fillStyle = p.strongLine;
  ctx.fillRect(pad, ruleY, width - pad * 2, 3);
  ctx.fillStyle = p.hairline;
  ctx.fillRect(pad, ruleY + 7, width - pad * 2, 1.5);

  if (isVertical) {
    // ================= 4:5 VERTICAL EDITORIAL LAYOUT (1080 x 1350) =================
    const heroY = ruleY + 56;
    ctx.fillStyle = p.muted;
    ctx.font = `700 18px ${mono}`;
    ctx.fillText(isZh ? '年度隐形暗扣总额 / ANNUAL HIDDEN DRAIN' : 'ANNUAL HIDDEN DRAIN', pad, heroY);

    ctx.fillStyle = p.vermilion;
    ctx.font = `700 108px ${mono}`;
    const drainText = formatMoney(report.annualizedDrainBase, cur, {
      decimals: approx ? 0 : 0,
      approximate: approx,
    });
    ctx.fillText(drainText, pad, heroY + 114);

    ctx.fillStyle = p.secondary;
    ctx.font = `500 24px ${sans}`;
    const subHero = isZh
      ? `折合每月悄悄流走 ${formatMoney(report.monthlyDrainBase, cur, { approximate: approx })} · 共揪出 ${report.assassins.length} 个续费项目`
      : `${formatMoney(report.monthlyDrainBase, cur, { approximate: approx })}/mo leaking quietly across ${report.assassins.length} recurring charges`;
    ctx.fillText(subHero, pad, heroY + 158);

    // 3-column KPI Strip
    const stripY = heroY + 196;
    const stripH = 132;
    const innerW = width - pad * 2;
    const colW = innerW / 3;

    ctx.fillStyle = p.card;
    ctx.fillRect(pad, stripY, innerW, stripH);
    ctx.strokeStyle = p.hairline;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, stripY, innerW, stripH);

    // Vertical dividers
    ctx.beginPath();
    ctx.moveTo(pad + colW, stripY);
    ctx.lineTo(pad + colW, stripY + stripH);
    ctx.moveTo(pad + colW * 2, stripY);
    ctx.lineTo(pad + colW * 2, stripY + stripH);
    ctx.stroke();

    const kpis = [
      {
        label: isZh ? '高危刺客警报' : 'TRAPS FLAGGED',
        val: `${totalTraps}`,
        sub: isZh ? `涨价 ${report.trapCounts.stealth_price_hike} · 陷阱 ${report.trapCounts.trial_to_paid} · 重复 ${report.trapCounts.cross_platform_duplicate}` : `${report.trapCounts.stealth_price_hike} hikes · ${report.trapCounts.trial_to_paid} trials`,
        color: p.vermilion,
      },
      {
        label: isZh ? '今年已斩杀省下' : 'SAVED THIS YEAR',
        val: formatMoney(savedAnnual, cur, { decimals: 0, approximate: approx }),
        sub: isZh ? `已斩杀 ${killedCount} / ${report.assassins.length} 项` : `${killedCount} / ${report.assassins.length} killed`,
        color: p.forest,
      },
      {
        label: isZh ? '已自动对冲干扰' : 'DEDUP EXCLUDED',
        val: `${report.dedupRecords.length}`,
        sub: isZh ? `互转与退款 ${formatMoney(report.totalExcludedAmountBase, cur, { compact: true })}` : `Transfers/refunds cleared`,
        color: p.ink,
      },
    ];

    kpis.forEach((k, i) => {
      const kx = pad + i * colW + 24;
      ctx.fillStyle = p.muted;
      ctx.font = `700 15px ${mono}`;
      ctx.fillText(k.label, kx, stripY + 34);
      ctx.fillStyle = k.color;
      ctx.font = `700 42px ${mono}`;
      ctx.fillText(k.val, kx, stripY + 86);
      ctx.fillStyle = p.secondary;
      ctx.font = `500 15px ${sans}`;
      ctx.fillText(fitText(ctx, k.sub, colW - 40), kx, stripY + 114);
    });

    // Biggest Price Hike Spotlight Banner
    let listStartY = stripY + stripH + 40;
    if (report.biggestPriceHike) {
      const h = report.biggestPriceHike;
      ctx.fillStyle = p.vermilionSoft;
      ctx.fillRect(pad, listStartY, innerW, 88);
      ctx.fillStyle = p.vermilion;
      ctx.fillRect(pad, listStartY, 6, 88);

      ctx.font = `700 16px ${mono}`;
      ctx.fillText(isZh ? '年度最大悄然涨价刺客 · BIGGEST STEALTH HIKE' : 'BIGGEST STEALTH PRICE HIKE', pad + 26, listStartY + 32);

      const mName = options.maskMerchantNames
        ? isZh
          ? '某流媒体会员'
          : 'Masked Subscription'
        : isZh
          ? h.merchantNameZh
          : h.merchantNameEn;
      const fromS = formatMoney(h.detail.fromAmount, h.detail.currency);
      const toS = formatMoney(h.detail.toAmount, h.detail.currency);

      ctx.fillStyle = p.ink;
      ctx.font = `700 26px ${sans}`;
      ctx.fillText(fitText(ctx, `${mName}  ${fromS} → ${toS}  (▲ +${h.detail.deltaPct.toFixed(0)}%)`, innerW - 48), pad + 26, listStartY + 68);
      listStartY += 120;
    }

    // Top 5 Assassins Broadsheet Table
    ctx.fillStyle = p.ink;
    ctx.font = `700 20px ${serif}`;
    ctx.fillText(isZh ? '主要隐形扣费清单 · TOP ASSASSINS' : 'TOP DETECTED ASSASSINS', pad, listStartY);

    ctx.fillStyle = p.strongLine;
    ctx.fillRect(pad, listStartY + 14, innerW, 2);

    const topItems = report.assassins.slice(0, 5);
    const rowH = 88;
    topItems.forEach((a, idx) => {
      const ry = listStartY + 24 + idx * rowH;
      const isKilled = options.killedIds.has(a.id);

      if (idx > 0) {
        ctx.fillStyle = p.hairline;
        ctx.fillRect(pad, ry, innerW, 1);
      }

      // Rank index
      ctx.fillStyle = isKilled ? p.forest : a.traps.length > 0 ? p.vermilion : p.muted;
      ctx.font = `700 20px ${mono}`;
      ctx.fillText(String(idx + 1).padStart(2, '0'), pad, ry + 40);

      // Name
      ctx.fillStyle = isKilled ? p.muted : p.ink;
      ctx.font = `700 24px ${sans}`;
      const displayName = maskMerchantLabel(a, idx, options.lang, options.maskMerchantNames);
      ctx.fillText(fitText(ctx, displayName, innerW - 310), pad + 48, ry + 39);

      // Trap or cadence subtitle
      const subStr =
        a.traps.length > 0
          ? isZh
            ? a.traps[0].summaryZh
            : a.traps[0].summaryEn
          : isZh
            ? `${a.cadence} · 已扣款 ${a.chargeCount} 次`
            : `${a.cadence} · ${a.chargeCount} charges`;
      ctx.fillStyle = a.traps.length > 0 && !isKilled ? p.vermilion : p.muted;
      ctx.font = `500 17px ${sans}`;
      ctx.fillText(fitText(ctx, subStr, innerW - 310), pad + 48, ry + 68);

      // Annualized amount right-aligned
      ctx.textAlign = 'right';
      ctx.fillStyle = isKilled ? p.forest : p.ink;
      ctx.font = `700 26px ${mono}`;
      const amtStr = `${formatMoney(a.annualizedDrainBase, cur, { decimals: 0, approximate: approx })}/${isZh ? '年' : 'yr'}`;
      ctx.fillText(amtStr, width - pad, ry + 42);

      ctx.fillStyle = isKilled ? p.forest : p.muted;
      ctx.font = `600 15px ${mono}`;
      ctx.fillText(
        isKilled ? (isZh ? '✓ 已斩杀' : '✓ KILLED') : `${formatMoney(a.latestAmount, a.latestCurrency)} / ${a.cadence}`,
        width - pad,
        ry + 68
      );
      ctx.textAlign = 'left';
    });

    // Footer stamp
    const footY = height - pad - 24;
    ctx.fillStyle = p.hairline;
    ctx.fillRect(pad, footY - 36, innerW, 1.5);

    ctx.fillStyle = p.forest;
    ctx.beginPath();
    ctx.arc(pad + 7, footY - 8, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.secondary;
    ctx.font = `600 16px ${mono}`;
    ctx.fillText(
      isZh ? '100% 本地离线运算 · 零云端上传 · 敏感账号已脱敏' : '100% LOCAL BROWSER RAM · ZERO CLOUD UPLOAD · PRIVACY REDACTED',
      pad + 24,
      footY - 2
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = p.muted;
    ctx.fillText('github.com/xixihhhh/subhunter', width - pad, footY - 2);
    ctx.textAlign = 'left';
  } else {
    // ================= 16:9 LANDSCAPE EDITORIAL LAYOUT (1200 x 675) =================
    const innerW = width - pad * 2;
    const leftW = Math.round(innerW * 0.45);
    const rightX = pad + leftW + 36;
    const rightW = innerW - leftW - 36;
    const bodyTop = ruleY + 34;

    // Left hero column
    ctx.fillStyle = p.muted;
    ctx.font = `700 15px ${mono}`;
    ctx.fillText(isZh ? '年度隐形暗扣总额 / ANNUAL HIDDEN DRAIN' : 'ANNUAL HIDDEN DRAIN', pad, bodyTop + 14);

    ctx.fillStyle = p.vermilion;
    ctx.font = `700 84px ${mono}`;
    ctx.fillText(formatMoney(report.annualizedDrainBase, cur, { decimals: 0, approximate: approx }), pad, bodyTop + 106);

    ctx.fillStyle = p.secondary;
    ctx.font = `500 20px ${sans}`;
    ctx.fillText(
      isZh
        ? `每月流走 ${formatMoney(report.monthlyDrainBase, cur, { approximate: approx })} · 检出 ${report.assassins.length} 项订阅`
        : `${formatMoney(report.monthlyDrainBase, cur, { approximate: approx })}/mo · ${report.assassins.length} assassins caught`,
      pad,
      bodyTop + 144
    );

    // 2x2 Mini KPI Grid on Left
    const gridY = bodyTop + 178;
    const boxW = (leftW - 14) / 2;
    const boxH = 104;
    const leftBoxes = [
      {
        label: isZh ? '高危陷阱' : 'TRAPS CAUGHT',
        val: `${totalTraps}`,
        color: p.vermilion,
      },
      {
        label: isZh ? '已斩杀年省' : 'SAVED BACK',
        val: formatMoney(savedAnnual, cur, { decimals: 0, approximate: approx }),
        color: p.forest,
      },
      {
        label: isZh ? '悄然涨价' : 'STEALTH HIKES',
        val: `${report.trapCounts.stealth_price_hike}`,
        color: p.vermilion,
      },
      {
        label: isZh ? '已剔除互转/退款' : 'DEDUP CLEARED',
        val: `${report.dedupRecords.length}`,
        color: p.ink,
      },
    ];

    leftBoxes.forEach((b, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = pad + col * (boxW + 14);
      const by = gridY + row * (boxH + 14);
      ctx.fillStyle = p.card;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = p.hairline;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.fillStyle = p.muted;
      ctx.font = `700 13px ${mono}`;
      ctx.fillText(b.label, bx + 16, by + 28);
      ctx.fillStyle = b.color;
      ctx.font = `700 34px ${mono}`;
      ctx.fillText(b.val, bx + 16, by + 76);
    });

    // Vertical divider
    ctx.fillStyle = p.hairline;
    ctx.fillRect(pad + leftW + 18, bodyTop, 1.5, height - bodyTop - pad - 48);

    // Right column: Top 4 Assassins
    ctx.fillStyle = p.ink;
    ctx.font = `700 18px ${serif}`;
    ctx.fillText(isZh ? '主要订阅刺客 · TOP ASSASSINS' : 'TOP DETECTED ASSASSINS', rightX, bodyTop + 14);
    ctx.fillStyle = p.strongLine;
    ctx.fillRect(rightX, bodyTop + 26, rightW, 2);

    const topItems = report.assassins.slice(0, 4);
    const rRowH = 92;
    topItems.forEach((a, idx) => {
      const ry = bodyTop + 34 + idx * rRowH;
      const isKilled = options.killedIds.has(a.id);
      if (idx > 0) {
        ctx.fillStyle = p.hairline;
        ctx.fillRect(rightX, ry, rightW, 1);
      }

      ctx.fillStyle = isKilled ? p.muted : p.ink;
      ctx.font = `700 21px ${sans}`;
      ctx.fillText(fitText(ctx, maskMerchantLabel(a, idx, options.lang, options.maskMerchantNames), rightW - 180), rightX, ry + 38);

      const subStr =
        a.traps.length > 0
          ? isZh
            ? a.traps[0].summaryZh
            : a.traps[0].summaryEn
          : `${a.cadence} · ${a.chargeCount}x`;
      ctx.fillStyle = a.traps.length > 0 && !isKilled ? p.vermilion : p.muted;
      ctx.font = `500 15px ${sans}`;
      ctx.fillText(fitText(ctx, subStr, rightW - 180), rightX, ry + 66);

      ctx.textAlign = 'right';
      ctx.fillStyle = isKilled ? p.forest : p.ink;
      ctx.font = `700 22px ${mono}`;
      ctx.fillText(
        `${formatMoney(a.annualizedDrainBase, cur, { decimals: 0, approximate: approx })}/${isZh ? '年' : 'yr'}`,
        rightX + rightW,
        ry + 38
      );
      ctx.fillStyle = isKilled ? p.forest : p.muted;
      ctx.font = `600 13px ${mono}`;
      ctx.fillText(isKilled ? (isZh ? '✓ 已斩杀' : '✓ KILLED') : a.cadence.toUpperCase(), rightX + rightW, ry + 64);
      ctx.textAlign = 'left';
    });

    // Footer
    const footY = height - pad - 12;
    ctx.fillStyle = p.hairline;
    ctx.fillRect(pad, footY - 30, innerW, 1.5);

    ctx.fillStyle = p.forest;
    ctx.beginPath();
    ctx.arc(pad + 6, footY - 8, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.secondary;
    ctx.font = `600 14px ${mono}`;
    ctx.fillText(
      isZh ? '100% 本地离线分析 · 零上传 · 隐私脱敏战报' : '100% LOCAL OFFLINE AUDIT · ZERO CLOUD UPLOAD · PRIVACY REDACTED',
      pad + 20,
      footY - 3
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = p.muted;
    ctx.fillText('xixihhhh.github.io/subhunter', width - pad, footY - 3);
    ctx.textAlign = 'left';
  }
}
