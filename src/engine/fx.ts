import type { CurrencyCode } from './types';

/**
 * Editable offline FX rates relative to CNY (1 unit of currency = X CNY).
 * Users can adjust these anytime in the Engine Calibration drawer or CLI.
 */
export const DEFAULT_FX_RATES_TO_CNY: Record<CurrencyCode, number> = {
  CNY: 1,
  USD: 7.24,
  EUR: 7.82,
  GBP: 9.18,
  JPY: 0.048,
  HKD: 0.93,
};

export const SUPPORTED_CURRENCIES: CurrencyCode[] = ['CNY', 'USD', 'EUR', 'GBP', 'JPY', 'HKD'];

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  CNY: '¥',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: 'JP¥',
  HKD: 'HK$',
};

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  fxRates: Record<CurrencyCode, number> = DEFAULT_FX_RATES_TO_CNY
): number {
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return roundMoney(amount);
  const fromRate = fxRates[from] ?? DEFAULT_FX_RATES_TO_CNY[from] ?? 1;
  const toRate = fxRates[to] ?? DEFAULT_FX_RATES_TO_CNY[to] ?? 1;
  if (toRate <= 0) return roundMoney(amount);
  return roundMoney((amount * fromRate) / toRate);
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode,
  options?: { decimals?: number; compact?: boolean; approximate?: boolean }
): string {
  const sym = CURRENCY_SYMBOLS[currency] ?? '¥';
  const decimals = options?.decimals ?? (currency === 'JPY' ? 0 : 2);
  let val = Number.isFinite(amount) ? amount : 0;

  if (options?.approximate) {
    if (Math.abs(val) >= 1000) {
      val = Math.round(val / 100) * 100;
      const formatted = val.toLocaleString('en-US', { maximumFractionDigits: 0 });
      return `~${sym}${formatted}`;
    }
    if (Math.abs(val) >= 100) {
      val = Math.round(val / 10) * 10;
      const formatted = val.toLocaleString('en-US', { maximumFractionDigits: 0 });
      return `~${sym}${formatted}`;
    }
  }

  const absVal = Math.abs(val);
  const sign = val < 0 ? '-' : '';

  if (options?.compact && absVal >= 10000) {
    return `${sign}${sym}${(absVal / 1000).toFixed(1)}k`;
  }

  const formatted = absVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${sym}${formatted}`;
}

export function normalizeCurrencyCode(raw?: string, fallback: CurrencyCode = 'CNY'): CurrencyCode {
  return recognizedCurrency(raw) ?? fallback;
}

export function recognizedCurrency(raw?: string): CurrencyCode | undefined {
  if (!raw) return;
  const s = raw.trim().toUpperCase();
  if (s === 'CNY' || s === 'RMB' || s === 'CNH' || s === '¥' || s === '￥' || s.includes('人民币')) return 'CNY';
  if (s === 'USD' || s === 'US$' || s === '$' || s.includes('美元')) return 'USD';
  if (s === 'EUR' || s === '€' || s.includes('欧元')) return 'EUR';
  if (s === 'GBP' || s === '£' || s.includes('英镑')) return 'GBP';
  if (s === 'JPY' || s === 'JP¥' || s.includes('日元')) return 'JPY';
  if (s === 'HKD' || s === 'HK$' || s.includes('港币')) return 'HKD';
}
