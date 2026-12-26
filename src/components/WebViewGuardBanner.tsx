import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';
import { detectInAppWebView } from '../engine/webview';
import type { UiLang } from '../engine/types';

interface WebViewGuardBannerProps {
  lang: UiLang;
  onCopied?: () => void;
}

async function copyCurrentUrl(): Promise<boolean> {
  const url = typeof window !== 'undefined' ? window.location.href : '';
  if (!url) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback for restricted WebViews
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const WebViewGuardBanner: React.FC<WebViewGuardBannerProps> = ({ lang, onCopied }) => {
  const status = useMemo(() => detectInAppWebView(), []);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!status.isInAppWebView || dismissed) return null;

  const isZh = lang === 'zh';

  const handleCopy = async () => {
    const ok = await copyCurrentUrl();
    if (ok) {
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      role="region"
      aria-label={isZh ? '内置浏览器打开提示' : 'In-App Browser Notice'}
      data-testid="webview-guard-banner"
      className="webview-guard-bar border-b border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#3F3F46] dark:bg-[#18181C] dark:text-[#F5F4F0]"
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:flex-nowrap sm:px-6">
        <div className="flex min-w-0 flex-1 items-start gap-2 text-[11.5px] leading-snug sm:items-center sm:text-[12px]">
          <span
            aria-hidden="true"
            className="mt-1 inline-block h-2 w-2 shrink-0 bg-[#EF4444] sm:mt-0"
          />
          <div className="min-w-0">
            <span className="mr-1.5 inline-flex items-center gap-1 border border-[#F7F6F2]/25 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#F7F6F2]">
              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
              {isZh ? status.appNameZh : status.appNameEn}
            </span>
            {isZh ? (
              <span>
                当前环境可能限制账单导入与导出，请点右上角{' '}
                <strong className="font-mono text-white">···</strong> →{' '}
                <strong className="underline decoration-[#EF4444] underline-offset-2">
                  在浏览器打开
                </strong>
                <span className="hidden text-[#A1A1AA] md:inline">
                  {' '}
                  (Open in Browser)
                </span>
              </span>
            ) : (
              <span>
                File import &amp; offline PWA may be restricted here — tap{' '}
                <strong className="font-mono text-white">···</strong> →{' '}
                <strong className="underline decoration-[#EF4444] underline-offset-2">
                  Open in Browser
                </strong>
                <span className="hidden text-[#A1A1AA] md:inline">
                  {' '}
                  (在浏览器打开)
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="flex w-full shrink-0 items-center justify-end gap-1.5 sm:w-auto">
          <button
            type="button"
            data-testid="webview-copy-link"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[30px] items-center gap-1 border border-[#F7F6F2]/40 bg-[#F7F6F2] px-2.5 py-1 font-mono text-[10.5px] font-bold text-[#0C0C0E] transition-opacity hover:opacity-90 dark:bg-[#F5F4F0] dark:text-[#09090B]"
          >
            {copied ? <Check className="h-3 w-3 text-[#15803D]" /> : <Copy className="h-3 w-3" />}
            <span>
              {copied
                ? isZh
                  ? '已复制'
                  : 'Copied'
                : isZh
                  ? '复制链接'
                  : 'Copy Link'}
            </span>
          </button>

          <button
            type="button"
            data-testid="webview-dismiss"
            onClick={() => setDismissed(true)}
            aria-label={isZh ? '关闭内置浏览器提示' : 'Dismiss browser notice'}
            className="inline-flex h-[30px] w-[30px] items-center justify-center border border-[#F7F6F2]/25 text-[#D4D4D8] transition-colors hover:border-[#F7F6F2] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
