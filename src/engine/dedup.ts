import { roundMoney } from './fx';
import type { DedupRecord, NormalizedTx } from './types';

const CLOSED_STATUS_RE = /(?:交易关闭|已关闭|已取消|已撤销|cancelled|canceled|reverted|declined|failed|pending)/i;
const FULL_REFUND_STATUS_RE = /(?:已全额退款|全额退款|对方已退还|退款成功|refunded)/i;
const REFUND_CUE_RE = /(?:退款|退还|退回|冲正|refund|return|reversal|chargeback|merchandise\s*credit)/i;

const CREDIT_CARD_REPAY_RE =
  /(?:信用卡还款|花呗还款|白条还款|招行信用卡|建行信用卡|工行信用卡|中行信用卡|广发信用卡|中信信用卡|交行信用卡|浦发信用卡|兴业信用卡|autopay\s*payment|automatic\s*payment\s*-\s*thank|payment\s*thank\s*you|online\s*payment\s*-\s*thank|apple\s*card\s*payment|chase\s*card\s*serv|amex\s*epayment|credit\s*card\s*payment)/i;

const WALLET_TOPUP_RE =
  /(?:零钱充值|零钱提现|微信零钱|转入零钱通|零钱通转出|零钱通|余额宝|余利宝|理财通|朝朝宝|蚂蚁财富|基金申购|基金赎回|定期理财|余额充值|提现到银行卡|ach\s*deposit\s*internet\s*transfer|revolut\s*topup|top-?up|wallet\s*topup|add\s*money|wise\s*balance)/i;

const INTERNAL_TRANSFER_RE =
  /(?:内部转账|本人银行卡|银行卡转账|跨行转账|账户互转|转入本人|transfer\s*to\s*savings|transfer\s*from\s*checking|online\s*transfer|internal\s*transfer|account\s*transfer|savings\s*transfer)/i;

const DAY_MS = 86_400_000;

export interface DedupResult {
  transactions: NormalizedTx[];
  dedupRecords: DedupRecord[];
  totalExcludedAmountBase: number;
}

/**
 * Deterministically detects and cancels out:
 * 1. Closed / failed / cancelled transactions
 * 2. Credit card repayments (信用卡还款 / Autopay Payment - Thank You)
 * 3. Wallet / wealth-account internal transfers (银行卡 ↔ 零钱通 / 余额宝 / 理财通 / ACH top-ups)
 * 4. Cross-account opposite-direction identical-amount internal transfer pairs (±2 days)
 * 5. Reversed refunds within ±refundWindowDays (default ±14 days)
 */
export function deduplicateTransactions(
  inputTransactions: NormalizedTx[],
  refundWindowDays = 14
): DedupResult {
  // Clone transactions so input arrays are never mutated
  const txs: NormalizedTx[] = inputTransactions
    .map((t) => ({ ...t }))
    .sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));

  const dedupRecords: DedupRecord[] = [];
  let recordSeq = 0;

  // Pass 1: Closed/cancelled, Credit Card Repayments, Wallet/Wealth Internal Transfers, and Neutral flags
  // NOTE: Never test WALLET_TOPUP_RE against tx.paymentMethod because real WeChat/Alipay purchases
  // routinely use 零钱通 / 余额宝 as their funding payment method!
  for (const tx of txs) {
    const merchantAndDesc = `${tx.merchantRaw} ${tx.description}`;

    if (CLOSED_STATUS_RE.test(tx.status)) {
      tx.excludedReason = 'closed_or_cancelled';
      dedupRecords.push({
        id: `dedup_${++recordSeq}`,
        kind: 'closed_or_cancelled',
        reasonEn: `Closed/cancelled transaction (${tx.status})`,
        reasonZh: `交易已关闭或失败（${tx.status}）`,
        primaryTx: tx,
        excludedAmountBase: tx.amountInBase,
      });
      continue;
    }

    if (CREDIT_CARD_REPAY_RE.test(merchantAndDesc)) {
      tx.excludedReason = 'credit_card_repayment';
      dedupRecords.push({
        id: `dedup_${++recordSeq}`,
        kind: 'credit_card_repayment',
        reasonEn: 'Credit card repayment excluded to prevent double-counting',
        reasonZh: '信用卡/信用账户还款，剔除以防止重复统计消费',
        primaryTx: tx,
        excludedAmountBase: tx.amountInBase,
      });
      continue;
    }

    if (WALLET_TOPUP_RE.test(merchantAndDesc)) {
      tx.excludedReason = 'wallet_topup';
      dedupRecords.push({
        id: `dedup_${++recordSeq}`,
        kind: 'wallet_topup',
        reasonEn: 'Internal wallet / wealth transfer (Zero-wallet, YuEBao, Savings top-up)',
        reasonZh: '账户内资金划转（零钱通 / 余额宝 / 理财通 / 充值提现）',
        primaryTx: tx,
        excludedAmountBase: tx.amountInBase,
      });
      continue;
    }

    if (INTERNAL_TRANSFER_RE.test(merchantAndDesc) || tx.direction === 'neutral') {
      tx.excludedReason = 'internal_transfer';
      dedupRecords.push({
        id: `dedup_${++recordSeq}`,
        kind: 'internal_transfer',
        reasonEn: 'Internal account transfer / neutral balance movement',
        reasonZh: '不计收支 / 内部账户互转',
        primaryTx: tx,
        excludedAmountBase: tx.amountInBase,
      });
      continue;
    }
  }

  // Pass 2: Cross-account internal transfer pairs (different platforms/files, exact same amount, opposite direction, within ±2 days)
  for (const outTx of txs) {
    if (outTx.excludedReason || outTx.direction !== 'expense') continue;
    const isTransferLike = /(?:转账|转出|银行|储蓄|银行卡|transfer|bank|deposit|withdrawal|zelle|venmo)/i.test(
      `${outTx.merchantRaw} ${outTx.description}`
    );
    if (!isTransferLike) continue;

    for (const inTx of txs) {
      if (inTx.excludedReason || inTx.direction !== 'income') continue;
      if (inTx.platform === outTx.platform && inTx.sourceFile === outTx.sourceFile) continue;
      if (Math.abs(outTx.amountInBase - inTx.amountInBase) > 0.02) continue;
      if (Math.abs(outTx.timestamp - inTx.timestamp) > 2 * DAY_MS) continue;

      outTx.excludedReason = 'internal_transfer';
      outTx.linkedTxId = inTx.id;
      inTx.excludedReason = 'internal_transfer';
      inTx.linkedTxId = outTx.id;

      dedupRecords.push({
        id: `dedup_${++recordSeq}`,
        kind: 'internal_transfer',
        reasonEn: `Cross-account transfer cancelled (${outTx.platform} ↔ ${inTx.platform})`,
        reasonZh: `跨账户资金互转已对冲（${outTx.platform} ↔ ${inTx.platform}）`,
        primaryTx: outTx,
        matchedTx: inTx,
        excludedAmountBase: outTx.amountInBase,
      });
      break;
    }
  }

  // Pass 3: Explicit full-refund status on expense rows (e.g., WeChat "已全额退款")
  for (const exp of txs) {
    if (exp.excludedReason || exp.direction !== 'expense') continue;
    if (!FULL_REFUND_STATUS_RE.test(exp.status) || /partially refunded/i.test(exp.status)) continue;

    // Look for matching refund income row within ±refundWindowDays
    const matchedCredit = findMatchingRefundCredit(exp, txs, refundWindowDays);
    exp.excludedReason = 'refund_matched';
    if (matchedCredit) {
      exp.linkedTxId = matchedCredit.id;
      matchedCredit.excludedReason = 'refund_credit';
      matchedCredit.linkedTxId = exp.id;
    }
    dedupRecords.push({
      id: `dedup_${++recordSeq}`,
      kind: 'refund_pair',
      reasonEn: matchedCredit
        ? `Full refund paired within ${daysBetween(exp.timestamp, matchedCredit.timestamp)}d`
        : `Marked fully refunded (${exp.status})`,
      reasonZh: matchedCredit
        ? `已匹配 ${daysBetween(exp.timestamp, matchedCredit.timestamp)} 天内全额退款冲销`
        : `账单标注已全额退款（${exp.status}）`,
      primaryTx: exp,
      matchedTx: matchedCredit,
      excludedAmountBase: exp.amountInBase,
    });
  }

  // Pass 4: Match remaining refund income rows against expenses within ±refundWindowDays
  for (const credit of txs) {
    if (credit.excludedReason || credit.direction !== 'income') continue;
    const creditCue = REFUND_CUE_RE.test(`${credit.merchantRaw} ${credit.description} ${credit.status}`);

    // Find best matching expense within window
    let bestExpense: NormalizedTx | undefined;
    let bestDeltaDays = Infinity;

    for (const exp of txs) {
      if (exp.excludedReason || exp.direction !== 'expense') continue;
      if (Math.abs(exp.amountInBase - credit.amountInBase) > 0.02) continue;
      if (credit.refundReference && (exp.platform !== credit.platform || exp.orderId !== credit.refundReference)) continue;
      if (credit.platform === 'paypal' && (!creditCue || exp.currency !== credit.currency)) continue;

      const signedDays = (credit.timestamp - exp.timestamp) / DAY_MS;
      // Refund normally lands 0 to +refundWindowDays after expense (allow -1 day for timezone/clearing skew)
      if (signedDays < -1 || signedDays > refundWindowDays) continue;

      const sameMerchant =
        exp.merchantId === credit.merchantId ||
        fuzzyMerchantOverlap(exp.merchantRaw, credit.merchantRaw) ||
        fuzzyMerchantOverlap(exp.description, credit.description);

      if (!sameMerchant && !creditCue) continue;
      if (!sameMerchant && exp.platform !== credit.platform) continue;

      const absDays = Math.abs(signedDays);
      if (absDays < bestDeltaDays) {
        bestDeltaDays = absDays;
        bestExpense = exp;
      }
    }

    if (bestExpense) {
      bestExpense.excludedReason = 'refund_matched';
      bestExpense.linkedTxId = credit.id;
      credit.excludedReason = 'refund_credit';
      credit.linkedTxId = bestExpense.id;

      const dDays = daysBetween(bestExpense.timestamp, credit.timestamp);
      dedupRecords.push({
        id: `dedup_${++recordSeq}`,
        kind: 'refund_pair',
        reasonEn: `Reversed refund matched (${dDays}d after original charge)`,
        reasonZh: `匹配到 ${dDays} 天后原路退款，已自动对冲`,
        primaryTx: bestExpense,
        matchedTx: credit,
        excludedAmountBase: bestExpense.amountInBase,
      });
    }
  }

  // Pass 5: Mark remaining pure income (salary, red packets, etc.) as non_expense
  for (const tx of txs) {
    if (!tx.excludedReason && tx.direction !== 'expense') {
      tx.excludedReason = 'non_expense';
    }
  }

  const totalExcludedAmountBase = roundMoney(
    dedupRecords.reduce((acc, rec) => acc + rec.excludedAmountBase, 0)
  );

  return {
    transactions: txs,
    dedupRecords,
    totalExcludedAmountBase,
  };
}

function findMatchingRefundCredit(
  expense: NormalizedTx,
  txs: NormalizedTx[],
  windowDays: number
): NormalizedTx | undefined {
  for (const cand of txs) {
    if (cand.excludedReason || cand.direction !== 'income') continue;
    if (Math.abs(cand.amountInBase - expense.amountInBase) > 0.02) continue;
    if (cand.refundReference && (expense.platform !== cand.platform || expense.orderId !== cand.refundReference)) continue;
    const signedDays = (cand.timestamp - expense.timestamp) / DAY_MS;
    if (signedDays < -1 || signedDays > windowDays) continue;
    const sameMerchant =
      cand.merchantId === expense.merchantId ||
      fuzzyMerchantOverlap(cand.merchantRaw, expense.merchantRaw);
    if (sameMerchant || REFUND_CUE_RE.test(`${cand.merchantRaw} ${cand.description} ${cand.status}`)) {
      return cand;
    }
  }
  return undefined;
}

function fuzzyMerchantOverlap(a: string, b: string): boolean {
  const na = a.toLowerCase().replace(/[\s\-_*·•()（）]/g, '');
  const nb = b.toLowerCase().replace(/[\s\-_*·•()（）]/g, '');
  if (na.length < 2 || nb.length < 2) return false;
  return na.includes(nb) || nb.includes(na);
}

function daysBetween(t1: number, t2: number): number {
  return Math.max(0, Math.round(Math.abs(t2 - t1) / DAY_MS));
}
