import type { Platform, TxDirection } from './types';

export type BankPreset = 'cmb' | 'icbc' | 'paypal';

function normalize(s: string) {
  return s.normalize('NFKC').replace(/[\s\uFEFF]/g, '').toLowerCase();
}

const dateHeader = /^(?:交易日(?:期)?|交易时间|记账日(?:期)?|入账日(?:期)?|日期|交易日期及时间)/;
const debit = /^(?:支出(?:金额)?|付方发生额|借方(?:发生额|金额)?|发生额\(支出\)|交易金额\(支出\)|取款金额|支取金额)/;
const credit = /^(?:收入(?:金额)?|收方发生额|贷方(?:发生额|金额)?|发生额\(收入\)|交易金额\(收入\)|存款金额)/;
const amount = /^(?:交易金额|记账金额|入账金额|人民币金额|交易人民币金额|发生额|金额|本次交易金额|交易币金额)/;

/** Prefer distinct column combinations. Bank names only disambiguate bank-shaped rows. */
export function detectBankPreset(headers: string[], preamble: string): BankPreset | undefined {
  const h = headers.map(normalize);
  if (['date', 'name', 'type', 'status', 'currency'].every(c => h.includes(c)) &&
      (h.includes('gross') || h.includes('net'))) return 'paypal';
  if (!h.some(c => dateHeader.test(c)) || !h.some(c => amount.test(c) || debit.test(c) || credit.test(c))) return;
  const has = (re: RegExp) => h.some(c => re.test(c));
  if (/工商银行|工行|icbc/i.test(preamble)) return 'icbc';
  if (/招商银行|招行|cmb/i.test(preamble)) return 'cmb';
  if (has(/联机余额|交易地金额|卡号末四位|对手信息|对手方名称/)) return 'cmb';
  if (has(/交易场所|交易地区|交易国家|钞\/?汇|记账币种|交易地点|对方户名|交易金额\((收入|支出)\)/) &&
      has(/摘要|对方账号|交易类型|交易渠道|对方户名/)) return 'icbc';
  if (has(/交易备注|对方户名|对手名称/) ||
      (has(/交易摘要/) && has(/记账日|交易日|余额/))) return 'cmb';
  if (has(/对方账号|对方单位|交易网点|对方账户/) && (has(debit) || has(credit))) return 'icbc';
}

function bankDate(date: string, time: string, period: string) {
  let value = date.normalize('NFKC').replace(/^['=]/, '').trim()
    .replace(/年|月/g, '-').replace(/日/g, '').replace(/^(\d{4})(\d\d)(\d\d)(?:\s*(\d{6}))?$/, '$1-$2-$3 $4').trim();
  // Credit statements may omit the transaction year. Never guess from today's clock.
  const short = /^(\d{1,2})[-/](\d{1,2})$/.exec(value);
  if (short) {
    const dates = [...period.matchAll(/(20\d{2})[年./-](\d{1,2})/g)];
    const end = dates[dates.length - 1];
    if (!end) return '';
    value = `${Number(end[1]) - (Number(short[1]) > Number(end[2]) ? 1 : 0)}-${short[1]}-${short[2]}`;
  }
  if (!value.includes(' ') && time) value += ' ' + time;
  return value.replace(/ (\d\d)(\d\d)(\d\d)$/, ' $1:$2:$3');
}

export function normalizeStatementMoney(raw: string) {
  return raw.normalize('NFKC').replace(/^['=]/, '').replace(/[−﹣]/g, '-')
    .replace(/元$/, '').replace(/^(.+)-$/, '-$1').trim();
}

export function readBankColumns(platform: Platform, headers: string[], period: string) {
  if (platform !== 'cmb' && platform !== 'icbc' && platform !== 'paypal') return;
  const h = headers.map(normalize);
  const columns = (...patterns: RegExp[]) => {
    const indices = patterns.flatMap(re => h.map((cell, i) => re.test(cell) ? i : -1).filter(i => i !== -1));
    return (row: string[]) => indices.map(i => row[i]?.trim()).find(v => v && v !== '--' && v !== '-') || '';
  };
  const paypal = platform === 'paypal';
  const cmbCredit = platform === 'cmb' && (/信用卡/.test(period) || h.some(c => /卡号末四位|交易地金额|人民币金额|^交易日$/.test(c)));
  const date = columns(/^交易日(?:期)?$/, /^交易日期及时间|^日期时间|^date$/, /^记账日|^入账日|^日期$/, /^交易时间/);
  const time = columns(/^交易时间$|^时间$|^time$/);
  const timezone = columns(/^timezone$/);
  const name = columns(/^name$|^商[户家]名称$|^商户名$/, /^对手信息|^对手名称|^对手方名称|^对方户名|^交易对手(?!账号)|^交易对方$|^对方名称|^对方单位/, /^交易场所|^交易地点|^商户$/);
  const detail = columns(/^交易摘要|^摘要$|^交易说明$|^交易描述$|^商品名称$|^itemtitle$|^subject$/);
  const notes = columns(/^交易备注|^备注|^用途|^附言|^note$/);
  const type = columns(/^交易类型|^交易种类|^业务类型|^type$/);
  const dir = columns(/^借贷|^收支|^收\/支|^资金方向|^交易方向|^收付|^balanceimpact$/);
  const reference = columns(/^referencetxnid$|^referencetransactionid$|^原交易流水号$/);
  const status = columns(/^status$|^交易状态|^状态|^交易结果/);
  const charge = columns(debit);
  const deposit = columns(credit);
  const signed = columns(/^gross$/, /^net$/, /^人民币金额|^记账金额|^入账金额/, amount);
  const currency = columns(/^记账币种|^入账币种/, /^currency$|^币种|^货币|^交易币种/);
  const order = columns(/^transactionid$|^交易流水|^流水号|^交易单号|^订单号|^交易编号/);
  const lastFour = columns(/^卡号末四位|^卡号后四位/);
  return (row: string[]) => {
    const state = status(row);
    if (/^(pending|denied|failed|voided|cancell?ed|expired|unclaimed|rejected|processing|处理中|失败|交易失败|已取消|待处理)$/i.test(state)) return;
    const kind = type(row);
    const memo = detail(row);
    const note = notes(row);
    const merchant = name(row) || note || memo || kind;
    const desc = [...new Set([kind, memo, note].filter(x => x && x !== merchant))].join(' ');
    const text = [kind, memo, note].join(' ');
    const out = normalizeStatementMoney(charge(row));
    const incoming = normalizeStatementMoney(deposit(row));
    const hasDebit = /[1-9]/.test(out);
    const hasCredit = /[1-9]/.test(incoming);
    if (hasCredit && hasDebit) return;
    const money = hasDebit ? out : hasCredit ? incoming : normalizeStatementMoney(signed(row));
    const sign = /[-(]/.test(money) ? -1 : 1;
    const directionCell = dir(row);
    if (paypal && /^memo$/i.test(directionCell)) return;
    let direction: TxDirection;
    if (/还款|信用卡自动扣款|账户互转|本人转账|转入本人|跨行转账|内部转账|银证转账|自动转存|^转账$|bank (?:deposit|transfer)|withdrawal|transfer (?:to|from) bank|currency conversion|balance transfer|add funds|card confirmation/i.test(text.trim())) {
      direction = 'neutral';
    } else if (hasCredit || /收入|贷方|^贷$|转入|存入|^C$|^credit$/i.test(directionCell)) direction = 'income';
    else if (hasDebit || /支出|借方|^借$|转出|支取|^D$|^debit$/i.test(directionCell)) direction = 'expense';
    else if (/退款|冲正|退货|退回|返还|refund|reversal|chargeback/i.test(kind + ' ' + memo)) direction = 'income';
    else if (cmbCredit) direction = sign > 0 ? 'expense' : 'income';
    else if (!paypal && /消费|扣款|扣费|支付|代扣|支出/.test(kind || memo)) direction = 'expense';
    else direction = sign < 0 ? 'expense' : 'income';

    const tail = lastFour(row).match(/\d{4}$/)?.[0];
    const rawTime = time(row);
    const datedTime = /^\d{4}[-年./]?\d{1,2}[-月./]?\d{1,2}[ T日]/.test(rawTime);
    const dateValue = datedTime ? rawTime : date(row);
    return {
      date: bankDate(dateValue, dateValue === rawTime ? '' : rawTime, period),
      zone: paypal ? timezone(row) : '',
      amount: money, direction, merchant, description: desc, type: kind, status: state, order: order(row),
      refundReference: direction === 'income' && /退款|冲正|退货|refund|reversal|chargeback/i.test(text) ? reference(row) : '',
      currency: h.some(c => c.startsWith('人民币金额')) ? 'CNY' : currency(row),
      method: tail ? `${platform.toUpperCase()} •${tail}` : '',
    };
  };
}

/** Offset in minutes for PayPal's separate Time Zone column. */
export function timeZoneOffset(raw: string): number {
  const zone = raw.trim().toUpperCase();
  const fixed: Record<string, number> = {
    UTC: 0, GMT: 0, PST: -480, PDT: -420, MST: -420, MDT: -360,
    EST: -300, EDT: -240, CDT: -300, CET: 60, CEST: 120, JST: 540, HKT: 480,
  };
  if (Object.hasOwn(fixed, zone)) return fixed[zone];
  const match = /^(?:GMT|UTC)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(zone);
  if (!match || +match[2] > 14 || +(match[3] ?? 0) >= 60) return 0;
  return (match[1] === '-' ? -1 : 1) * (+match[2] * 60 + +(match[3] ?? 0));
}
