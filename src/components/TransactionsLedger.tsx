import React, { useMemo, useState } from 'react';
import { Pin, Search } from 'lucide-react';
import type { ForcedCadence } from '../engine/custom-rules';
import { formatMoney } from '../engine/fx';
import type { AuditReport, NormalizedTx, UiLang } from '../engine/types';
import { tPlatform } from '../i18n/dict';

interface TransactionsLedgerProps {
  report: AuditReport;
  lang: UiLang;
  onPinTransactionMerchant?: (tx: NormalizedTx, cadence: ForcedCadence) => void;
}

type TxFilter = 'all' | 'subscription' | 'normal' | 'excluded';

export const TransactionsLedger: React.FC<TransactionsLedgerProps> = ({
  report,
  lang,
  onPinTransactionMerchant,
}) => {
  const [filter, setFilter] = useState<TxFilter>('all');
  const [query, setQuery] = useState('');
  const [pageSize, setPageSize] = useState(60);

  const isZh = lang === 'zh';
  const subTxIds = useMemo(() => {
    const s = new Set<string>();
    for (const a of report.assassins) {
      for (const tx of a.transactions) s.add(tx.id);
    }
    return s;
  }, [report.assassins]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...report.allTransactions]
      .sort((a, b) => b.timestamp - a.timestamp)
      .filter((tx) => {
        if (filter === 'subscription' && !subTxIds.has(tx.id)) return false;
        if (filter === 'normal' && (Boolean(tx.excludedReason) || subTxIds.has(tx.id) || tx.direction !== 'expense')) return false;
        if (filter === 'excluded' && !tx.excludedReason) return false;
        if (!q) return true;
        return (
          tx.merchantRaw.toLowerCase().includes(q) ||
          tx.merchantNameEn.toLowerCase().includes(q) ||
          tx.merchantNameZh.toLowerCase().includes(q) ||
          tx.description.toLowerCase().includes(q) ||
          tx.date.includes(q)
        );
      });
  }, [report.allTransactions, filter, query, subTxIds]);

  const visible = filtered.slice(0, pageSize);

  const reasonLabel = (reason?: string) => {
    if (!reason) return null;
    const map: Record<string, { zh: string; en: string }> = {
      internal_transfer: { zh: '内部互转', en: 'Internal Transfer' },
      credit_card_repayment: { zh: '信用卡还款', en: 'Card Repayment' },
      wallet_topup: { zh: '零钱/余额宝划转', en: 'Wallet Top-up' },
      refund_matched: { zh: '已匹配退款', en: 'Refund Matched' },
      refund_credit: { zh: '退款入账', en: 'Refund Credit' },
      closed_or_cancelled: { zh: '已关闭订单', en: 'Closed' },
      non_expense: { zh: '非支出收入', en: 'Non-Expense' },
      manual_ignored: { zh: '已忽略', en: 'Ignored' },
    };
    return map[reason]?.[lang] ?? reason;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border border-[#E2DFD7] bg-white p-3 dark:border-[#242429] dark:bg-[#111114]">
        <div className="flex flex-wrap gap-1">
          {(
            [
              ['all', isZh ? '全部流水' : 'All'],
              ['subscription', isZh ? '周期订阅' : 'Subscriptions'],
              ['normal', isZh ? '普通消费' : 'Normal Spend'],
              ['excluded', isZh ? '已剔除/互转/退款' : 'Excluded / Dedup'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                filter === key
                  ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                  : 'border-[#E2DFD7] bg-transparent text-[#4A4945] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[210px] flex-1 sm:max-w-[260px]">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#78756E]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isZh ? '筛选日期、商户、说明...' : 'Filter date, merchant, memo...'}
            className="w-full border border-[#E2DFD7] bg-[#F7F6F2] py-1.5 pl-8 pr-2.5 text-[12px] text-[#0C0C0E] placeholder-[#78756E] focus:border-[#0C0C0E] focus:outline-none dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
          />
        </div>
      </div>

      <div className="overflow-x-auto border border-[#E2DFD7] bg-white dark:border-[#242429] dark:bg-[#111114]">
        <table className="w-full min-w-[660px] text-left text-[12px]">
          <thead className="border-b-2 border-[#0C0C0E] bg-[#F7F6F2] font-mono text-[10px] uppercase tracking-wider text-[#5C5A54] dark:border-[#3F3F46] dark:bg-[#18181C] dark:text-[#A1A1AA]">
            <tr>
              <th className="px-3 py-2">{isZh ? '日期' : 'Date'}</th>
              <th className="px-3 py-2">{isZh ? '来源渠道' : 'Platform'}</th>
              <th className="px-3 py-2">{isZh ? '原始商户 / 归并名称' : 'Merchant'}</th>
              <th className="px-3 py-2">{isZh ? '审计状态' : 'Audit Tag'}</th>
              <th className="px-3 py-2 text-right">{isZh ? '金额' : 'Amount'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE4] dark:divide-[#1E1E24]">
            {visible.map((tx) => {
              const isSub = subTxIds.has(tx.id);
              const excl = reasonLabel(tx.excludedReason);
              return (
                <tr key={tx.id} className={tx.excludedReason ? 'opacity-65' : ''}>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] tabular-nums text-[#5C5A54] dark:text-[#A1A1AA]">
                    {tx.date}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[11.5px] text-[#4A4945] dark:text-[#A1A1AA]">
                    {tPlatform(tx.platform, lang)}
                  </td>
                  <td className="max-w-[260px] px-3 py-2">
                    <div className="truncate font-medium text-[#0C0C0E] dark:text-[#F5F4F0]" title={tx.merchantRaw}>
                      {isZh ? tx.merchantNameZh : tx.merchantNameEn}
                    </div>
                    <div className="truncate text-[11px] text-[#78756E]" title={`${tx.merchantRaw} · ${tx.description}`}>
                      {tx.merchantRaw}
                      {tx.description ? ` · ${tx.description}` : ''}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {excl ? (
                      <span className="border border-[#D4D0C5] bg-[#F0EEE7] px-1.5 py-0.5 font-mono text-[10px] text-[#5C5A54] dark:border-[#32323A] dark:bg-[#1E1E24] dark:text-[#A1A1AA]">
                        {excl}
                      </span>
                    ) : isSub ? (
                      <span className="border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#F87171]">
                        {isZh ? '周期订阅' : 'RECURRING'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-[#78756E]">
                          {isZh ? '普通消费' : 'EXPENSE'}
                        </span>
                        {onPinTransactionMerchant && tx.direction === 'expense' && (
                          <button
                            type="button"
                            onClick={() => onPinTransactionMerchant(tx, 'monthly')}
                            title={isZh ? '强制标为每月订阅' : 'Pin as Monthly recurring'}
                            className="inline-flex items-center gap-0.5 border border-[#E2DFD7] bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#4A4945] hover:border-[#0C0C0E] hover:text-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#A1A1AA]"
                          >
                            <Pin className="h-2.5 w-2.5" />
                            {isZh ? '标周期' : 'Pin'}
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold tabular-nums">
                    <span
                      className={
                        tx.excludedReason
                          ? 'text-[#78756E] line-through'
                          : tx.direction === 'income'
                            ? 'text-[#15803D]'
                            : 'text-[#0C0C0E] dark:text-[#F5F4F0]'
                      }
                    >
                      {formatMoney(tx.amount, tx.currency)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filtered.length > visible.length && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setPageSize((n) => n + 80)}
            className="border border-[#E2DFD7] bg-white px-4 py-1.5 font-mono text-[11px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#111114] dark:text-[#F5F4F0]"
          >
            {isZh
              ? `加载更多（已显示 ${visible.length} / ${filtered.length}）`
              : `Load more (${visible.length} / ${filtered.length})`}
          </button>
        </div>
      )}
    </div>
  );
};
