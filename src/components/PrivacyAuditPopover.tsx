import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ShieldCheck, Wifi, WifiOff, X } from 'lucide-react';
import {
  formatAuditBytes,
  subscribePrivacyAudit,
  type PrivacyAuditSnapshot,
} from '../engine/privacy-audit';
import type { UiLang } from '../engine/types';
import { UI_COPY } from '../i18n/dict';

interface PrivacyAuditPopoverProps {
  lang: UiLang;
  initialOpen?: boolean;
}

export const PrivacyAuditPopover: React.FC<PrivacyAuditPopoverProps> = ({
  lang,
  initialOpen = false,
}) => {
  const [open, setOpen] = useState(initialOpen);
  const [snapshot, setSnapshot] = useState<PrivacyAuditSnapshot>({
    uploadedBytes: 0,
    externalRequests: 0,
    sameOriginResources: 0,
    externalUrls: [],
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    observerActive: false,
    lastCheckedAt: Date.now(),
  });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return subscribePrivacyAudit(setSnapshot);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';
  const isZeroClean = snapshot.uploadedBytes === 0 && snapshot.externalRequests === 0;
  const formattedBytes = formatAuditBytes(snapshot.uploadedBytes);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="privacy-audit-trigger"
        title={isZh ? '点击查看实时零上传隐私审计' : 'Click to inspect live zero-upload privacy audit'}
        className="group inline-flex items-center gap-1.5 rounded-none border border-[#BBF7D0] bg-[#F0FDF4]/85 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-[#15803D] transition-colors hover:border-[#15803D] hover:bg-[#DCFCE7] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/10 dark:text-[#4ADE80] dark:hover:border-[#4ADE80] dark:hover:bg-[#22C55E]/20"
      >
        <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#15803D] dark:bg-[#22C55E]" />
        <span className="truncate">{copy.offlineBadge}</span>
        <ChevronDown
          className={`h-2.5 w-2.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={copy.privacyAuditTitle}
          data-testid="privacy-audit-popover"
          className="absolute left-0 top-full z-50 mt-2 w-[calc(100vw-24px)] max-w-[366px] border border-[#0C0C0E] bg-white shadow-xl sm:w-[360px] dark:border-[#3F3F46] dark:bg-[#111114]"
        >
          {/* Crisp Broadsheet Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E2DFD7] bg-[#FAF9F5] px-3.5 py-2.5 dark:border-[#242429] dark:bg-[#16161B]">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#15803D] dark:text-[#4ADE80]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{copy.privacyAuditTitle}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase ${
                  snapshot.isOnline
                    ? 'border-[#E2DFD7] bg-white text-[#5C5A54] dark:border-[#2C2C33] dark:bg-[#111114] dark:text-[#A1A1AA]'
                    : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#22C55E]/40 dark:bg-[#22C55E]/15 dark:text-[#4ADE80]'
                }`}
              >
                {snapshot.isOnline ? (
                  <>
                    <Wifi className="h-2.5 w-2.5" />
                    {isZh ? '联网待命' : 'ONLINE'}
                  </>
                ) : (
                  <>
                    <WifiOff className="h-2.5 w-2.5" />
                    {isZh ? '已断网运行' : 'OFFLINE MODE'}
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close privacy audit"
                className="border border-[#E2DFD7] p-0.5 text-[#5C5A54] hover:border-[#0C0C0E] hover:text-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA] dark:hover:border-[#F5F4F0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Live PerformanceObserver Metrics */}
          <div className="space-y-3 p-3.5">
            <div
              className={`border px-3 py-2.5 ${
                isZeroClean
                  ? 'border-[#BBF7D0] bg-[#F0FDF4]/80 dark:border-[#22C55E]/35 dark:bg-[#22C55E]/10'
                  : 'border-[#FECACA] bg-[#FEF2F2] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/10'
              }`}
            >
              <div className="font-mono text-[12px] font-bold tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                Uploaded Bytes: {formattedBytes} · External Requests: {snapshot.externalRequests}
              </div>
              {isZh && (
                <div className="mt-1 font-mono text-[11px] font-semibold tabular-nums text-[#166534] dark:text-[#86EFAC]">
                  已上传字节：{formattedBytes} · 外部网络请求：{snapshot.externalRequests} 次
                </div>
              )}
              <div className="mt-1.5 flex items-center justify-between border-t border-[#BBF7D0]/70 pt-1.5 font-mono text-[10px] text-[#5C5A54] dark:border-[#22C55E]/20 dark:text-[#A1A1AA]">
                <span>
                  {isZh ? '同源静态壳资源' : 'Same-origin static shell'}: {snapshot.sameOriginResources}
                </span>
                <span className="text-[#15803D] dark:text-[#4ADE80]">
                  PerformanceObserver: {snapshot.observerActive ? 'LIVE' : 'READY'}
                </span>
              </div>
            </div>

            {/* Bilingual Airplane Mode Tip */}
            <div className="border-l-2 border-[#0C0C0E] bg-[#F7F6F2] px-3 py-2 text-[11.5px] leading-relaxed text-[#272623] dark:border-[#71717A] dark:bg-[#18181C] dark:text-[#D4D4D8]">
              <p className="font-medium">{copy.privacyAuditTip}</p>
              <p className="mt-1 font-mono text-[10.5px] text-[#5C5A54] dark:text-[#A1A1AA]">
                {copy.privacyAuditTipAlt}
              </p>
            </div>

            <p className="text-[11px] leading-snug text-[#78756E]">
              {copy.privacyAuditFooter}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
