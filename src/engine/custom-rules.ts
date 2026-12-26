import type { Cadence, NormalizedTx } from './types';

export const CUSTOM_RULES_STORAGE_KEY = 'subhunter_custom_rules_v1';

export type ForcedCadence = 'monthly' | 'quarterly' | 'annual';

export interface MerchantAliasRule {
  id: string;
  patterns: string[];
  targetName: string;
  targetMerchantId: string;
  createdAt: string;
}

export interface IgnoredMerchantRule {
  id: string;
  pattern: string;
  label?: string;
  createdAt: string;
}

export interface PinnedCadenceRule {
  id: string;
  pattern: string;
  label?: string;
  cadence: ForcedCadence;
  createdAt: string;
}

export interface CustomRulesBundle {
  version: 1;
  updatedAt: string;
  aliases: MerchantAliasRule[];
  ignored: IgnoredMerchantRule[];
  pinnedCadences: PinnedCadenceRule[];
}

export interface RulesStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function slugifyRuleTarget(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return `rule_${cleaned.slice(0, 48) || 'merchant'}`;
}

function makeRuleId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyRulesBundle(): CustomRulesBundle {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    aliases: [],
    ignored: [],
    pinnedCadences: [],
  };
}

export function countActiveCustomRules(bundle?: CustomRulesBundle | null): number {
  if (!bundle) return 0;
  return bundle.aliases.length + bundle.ignored.length + bundle.pinnedCadences.length;
}

export function matchesRulePattern(pattern: string, candidates: string[]): boolean {
  const needle = normalizeToken(pattern);
  if (!needle) return false;
  for (const raw of candidates) {
    const hay = normalizeToken(raw);
    if (!hay) continue;
    if (hay === needle || hay.includes(needle)) {
      return true;
    }
  }
  return false;
}

/**
 * Adds or merges an alias rule mapping one or more raw merchant strings to a unified target name.
 */
export function upsertAliasRule(
  bundle: CustomRulesBundle,
  patterns: string[],
  targetName: string,
  targetMerchantId?: string
): CustomRulesBundle {
  const cleanTarget = targetName.trim();
  const cleanPatterns = Array.from(
    new Set(
      patterns
        .map((p) => p.trim())
        .filter(Boolean)
    )
  );
  if (!cleanTarget || cleanPatterns.length === 0) return bundle;

  const targetKey = normalizeToken(cleanTarget);
  const existingIdx = bundle.aliases.findIndex(
    (r) => normalizeToken(r.targetName) === targetKey || (targetMerchantId && r.targetMerchantId === targetMerchantId)
  );

  const now = new Date().toISOString();
  const nextAliases = [...bundle.aliases];

  if (existingIdx >= 0) {
    const existing = nextAliases[existingIdx];
    const mergedPatterns = Array.from(
      new Set([...existing.patterns, ...cleanPatterns])
    );
    nextAliases[existingIdx] = {
      ...existing,
      targetName: cleanTarget,
      targetMerchantId: targetMerchantId || existing.targetMerchantId,
      patterns: mergedPatterns,
    };
  } else {
    nextAliases.push({
      id: makeRuleId('alias'),
      patterns: cleanPatterns,
      targetName: cleanTarget,
      targetMerchantId: targetMerchantId || slugifyRuleTarget(cleanTarget),
      createdAt: now,
    });
  }

  return {
    ...bundle,
    updatedAt: now,
    aliases: nextAliases,
  };
}

/**
 * Adds a merchant ignore rule (prevents false-positive recurring items like rent or weekly lunch).
 */
export function addIgnoredRule(
  bundle: CustomRulesBundle,
  pattern: string,
  label?: string
): CustomRulesBundle {
  const cleanPattern = pattern.trim();
  if (!cleanPattern) return bundle;

  const key = normalizeToken(cleanPattern);
  if (bundle.ignored.some((r) => normalizeToken(r.pattern) === key)) {
    return bundle;
  }

  const now = new Date().toISOString();
  return {
    ...bundle,
    updatedAt: now,
    ignored: [
      ...bundle.ignored,
      {
        id: makeRuleId('ignore'),
        pattern: cleanPattern,
        label: label?.trim() || cleanPattern,
        createdAt: now,
      },
    ],
  };
}

/**
 * Pins / force-marks a merchant as Monthly, Quarterly, or Yearly recurring.
 */
export function upsertPinnedCadenceRule(
  bundle: CustomRulesBundle,
  pattern: string,
  cadence: ForcedCadence,
  label?: string
): CustomRulesBundle {
  const cleanPattern = pattern.trim();
  if (!cleanPattern) return bundle;

  const key = normalizeToken(cleanPattern);
  const now = new Date().toISOString();
  const nextPinned = [...bundle.pinnedCadences];
  const idx = nextPinned.findIndex((r) => normalizeToken(r.pattern) === key);

  if (idx >= 0) {
    nextPinned[idx] = {
      ...nextPinned[idx],
      cadence,
      label: label?.trim() || nextPinned[idx].label || cleanPattern,
    };
  } else {
    nextPinned.push({
      id: makeRuleId('pin'),
      pattern: cleanPattern,
      label: label?.trim() || cleanPattern,
      cadence,
      createdAt: now,
    });
  }

  return {
    ...bundle,
    updatedAt: now,
    pinnedCadences: nextPinned,
  };
}

export function removeCustomRule(
  bundle: CustomRulesBundle,
  kind: 'alias' | 'ignored' | 'pinned',
  ruleId: string
): CustomRulesBundle {
  const now = new Date().toISOString();
  if (kind === 'alias') {
    return {
      ...bundle,
      updatedAt: now,
      aliases: bundle.aliases.filter((r) => r.id !== ruleId),
    };
  }
  if (kind === 'ignored') {
    return {
      ...bundle,
      updatedAt: now,
      ignored: bundle.ignored.filter((r) => r.id !== ruleId),
    };
  }
  return {
    ...bundle,
    updatedAt: now,
    pinnedCadences: bundle.pinnedCadences.filter((r) => r.id !== ruleId),
  };
}

/**
 * Rewrites transactions matching any Merchant Alias/Merge rule into a single canonical merchant
 * BEFORE recurring cadence detection runs.
 */
export function applyAliasRulesToTransactions(
  transactions: NormalizedTx[],
  rules?: CustomRulesBundle | null
): NormalizedTx[] {
  if (!rules || rules.aliases.length === 0) return transactions;

  return transactions.map((tx) => {
    const candidates = [
      tx.merchantRaw,
      tx.merchantId,
      tx.merchantCanonical,
      tx.merchantNameEn,
      tx.merchantNameZh,
      `${tx.merchantRaw} ${tx.description}`,
    ];

    for (const rule of rules.aliases) {
      const matched = rule.patterns.some((pat) => matchesRulePattern(pat, candidates));
      if (matched) {
        return {
          ...tx,
          merchantId: rule.targetMerchantId,
          merchantCanonical: rule.targetMerchantId,
          merchantNameEn: rule.targetName,
          merchantNameZh: rule.targetName,
        };
      }
    }

    return tx;
  });
}

/**
 * Checks if a merchant (or any of its transactions) is excluded by a user Ignore rule.
 */
export function isMerchantIgnoredByCustomRules(
  merchantId: string,
  txs: NormalizedTx[],
  rules?: CustomRulesBundle | null
): boolean {
  if (!rules || rules.ignored.length === 0) return false;
  const candidates = new Set<string>([merchantId]);
  for (const tx of txs) {
    candidates.add(tx.merchantRaw);
    candidates.add(tx.merchantNameEn);
    candidates.add(tx.merchantNameZh);
    candidates.add(tx.merchantCanonical);
  }
  const list = Array.from(candidates);
  return rules.ignored.some((rule) => matchesRulePattern(rule.pattern, list));
}

/**
 * Finds a matching user-pinned cadence override (Monthly / Quarterly / Yearly) for a merchant.
 */
export function findPinnedCadenceRule(
  merchantId: string,
  txs: NormalizedTx[],
  rules?: CustomRulesBundle | null
): PinnedCadenceRule | null {
  if (!rules || rules.pinnedCadences.length === 0) return null;
  const candidates = new Set<string>([merchantId]);
  for (const tx of txs) {
    candidates.add(tx.merchantRaw);
    candidates.add(tx.merchantNameEn);
    candidates.add(tx.merchantNameZh);
    candidates.add(tx.merchantCanonical);
  }
  const list = Array.from(candidates);
  for (const rule of rules.pinnedCadences) {
    if (matchesRulePattern(rule.pattern, list)) {
      return rule;
    }
  }
  return null;
}

export function forcedCadenceDefaultDays(cadence: ForcedCadence): number {
  if (cadence === 'monthly') return 30;
  if (cadence === 'quarterly') return 91;
  return 365;
}

export function isForcedCadenceValue(value: unknown): value is ForcedCadence {
  return value === 'monthly' || value === 'quarterly' || value === 'annual';
}

export function cadenceToForcedCadence(cadence: Cadence): ForcedCadence {
  if (cadence === 'quarterly') return 'quarterly';
  if (cadence === 'annual') return 'annual';
  return 'monthly';
}

/**
 * Serializes the Custom Rules bundle to portable `subhunter-rules.json` (100% local, zero cloud).
 */
export function serializeCustomRulesJson(bundle: CustomRulesBundle): string {
  const payload = {
    tool: 'SubHunter',
    format: 'subhunter-rules',
    version: 1,
    exportedAt: new Date().toISOString(),
    updatedAt: bundle.updatedAt,
    aliases: bundle.aliases,
    ignored: bundle.ignored,
    pinnedCadences: bundle.pinnedCadences,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export interface ParsedRulesImportResult {
  ok: boolean;
  bundle?: CustomRulesBundle;
  importedCount: number;
  error?: string;
}

/**
 * Parses and validates an imported `subhunter-rules.json` file safely without throwing.
 */
export function parseCustomRulesJson(
  rawJson: string,
  mergeInto?: CustomRulesBundle
): ParsedRulesImportResult {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, importedCount: 0, error: 'Invalid rules JSON root object.' };
    }

    const rawAliases = Array.isArray(parsed.aliases) ? parsed.aliases : [];
    const rawIgnored = Array.isArray(parsed.ignored) ? parsed.ignored : [];
    const rawPinned = Array.isArray(parsed.pinnedCadences) ? parsed.pinnedCadences : [];

    if (
      parsed.aliases !== undefined &&
      !Array.isArray(parsed.aliases)
    ) {
      return { ok: false, importedCount: 0, error: 'Field "aliases" must be an array.' };
    }

    let next: CustomRulesBundle = mergeInto
      ? {
          version: 1,
          updatedAt: new Date().toISOString(),
          aliases: [...mergeInto.aliases],
          ignored: [...mergeInto.ignored],
          pinnedCadences: [...mergeInto.pinnedCadences],
        }
      : createEmptyRulesBundle();

    let importedCount = 0;

    for (const item of rawAliases) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const targetName = typeof obj.targetName === 'string' ? obj.targetName.trim() : '';
      const patterns = Array.isArray(obj.patterns)
        ? obj.patterns.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];
      const targetMerchantId =
        typeof obj.targetMerchantId === 'string' && obj.targetMerchantId.trim()
          ? obj.targetMerchantId.trim()
          : undefined;
      if (targetName && patterns.length > 0) {
        next = upsertAliasRule(next, patterns, targetName, targetMerchantId);
        importedCount++;
      }
    }

    for (const item of rawIgnored) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const pattern = typeof obj.pattern === 'string' ? obj.pattern.trim() : '';
      const label = typeof obj.label === 'string' ? obj.label.trim() : undefined;
      if (pattern) {
        next = addIgnoredRule(next, pattern, label);
        importedCount++;
      }
    }

    for (const item of rawPinned) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const pattern = typeof obj.pattern === 'string' ? obj.pattern.trim() : '';
      const cadence = obj.cadence;
      const label = typeof obj.label === 'string' ? obj.label.trim() : undefined;
      if (pattern && isForcedCadenceValue(cadence)) {
        next = upsertPinnedCadenceRule(next, pattern, cadence, label);
        importedCount++;
      }
    }

    return {
      ok: true,
      bundle: next,
      importedCount,
    };
  } catch (err) {
    return {
      ok: false,
      importedCount: 0,
      error: err instanceof Error ? err.message : 'Failed to parse JSON.',
    };
  }
}

export function loadCustomRulesFromStorage(storage?: RulesStorageLike): CustomRulesBundle {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return createEmptyRulesBundle();
  try {
    const raw = store.getItem(CUSTOM_RULES_STORAGE_KEY);
    if (!raw) return createEmptyRulesBundle();
    const res = parseCustomRulesJson(raw);
    return res.ok && res.bundle ? res.bundle : createEmptyRulesBundle();
  } catch {
    return createEmptyRulesBundle();
  }
}

export function saveCustomRulesToStorage(
  bundle: CustomRulesBundle,
  storage?: RulesStorageLike
): boolean {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return false;
  try {
    store.setItem(CUSTOM_RULES_STORAGE_KEY, serializeCustomRulesJson(bundle));
    return true;
  } catch {
    return false;
  }
}
