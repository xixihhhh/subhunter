export interface ResourceTimingLike {
  name: string;
  initiatorType?: string;
  transferSize?: number;
  encodedBodySize?: number;
}

export interface PrivacyAuditSnapshot {
  uploadedBytes: number;
  externalRequests: number;
  sameOriginResources: number;
  externalUrls: string[];
  isOnline: boolean;
  observerActive: boolean;
  lastCheckedAt: number;
}

const LOCAL_PROTOCOLS = new Set(['data:', 'blob:', 'about:', 'chrome-extension:', 'moz-extension:']);

/**
 * Determines whether a PerformanceResourceTiming URL points to an external network origin
 * (different from the local page origin).
 */
export function isExternalResourceUrl(url: string, currentOrigin: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed, currentOrigin && currentOrigin !== 'null' ? currentOrigin : 'http://localhost');
    if (LOCAL_PROTOCOLS.has(parsed.protocol)) return false;
    if (parsed.protocol === 'file:') return false;
    if (!currentOrigin || currentOrigin === 'null') {
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }
    return parsed.origin !== currentOrigin;
  } catch {
    return false;
  }
}

export function formatAuditBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe === 0) return '0 B';
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Pure audit calculator over PerformanceResourceTiming entries.
 * Counts external requests and any bytes transmitted to external API endpoints.
 */
export function computePrivacyAuditSnapshot(
  entries: ReadonlyArray<ResourceTimingLike>,
  currentOrigin: string,
  options?: {
    extraUploadedBytes?: number;
    isOnline?: boolean;
    observerActive?: boolean;
    now?: number;
  }
): PrivacyAuditSnapshot {
  const externalUrls: string[] = [];
  let sameOriginResources = 0;
  let uploadedBytes = Math.max(0, options?.extraUploadedBytes ?? 0);

  for (const entry of entries) {
    if (!entry || !entry.name) continue;
    if (isExternalResourceUrl(entry.name, currentOrigin)) {
      externalUrls.push(entry.name);
      const initiator = (entry.initiatorType ?? '').toLowerCase();
      if (initiator === 'fetch' || initiator === 'xmlhttprequest' || initiator === 'beacon') {
        uploadedBytes += Math.max(0, entry.transferSize ?? entry.encodedBodySize ?? 0);
      }
    } else {
      sameOriginResources++;
    }
  }

  return {
    uploadedBytes,
    externalRequests: externalUrls.length,
    sameOriginResources,
    externalUrls,
    isOnline: options?.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true),
    observerActive: options?.observerActive ?? false,
    lastCheckedAt: options?.now ?? Date.now(),
  };
}

/**
 * Live browser subscriber backed by PerformanceObserver (`entryType: 'resource'`).
 * Tracks zero-upload guarantee in real time and reacts to offline/airplane-mode switches.
 */
export function subscribePrivacyAudit(onUpdate: (snapshot: PrivacyAuditSnapshot) => void): () => void {
  if (typeof window === 'undefined' || typeof performance === 'undefined') {
    onUpdate(
      computePrivacyAuditSnapshot([], '', {
        isOnline: false,
        observerActive: false,
      })
    );
    return () => {};
  }

  const origin = window.location.origin;
  const seenEntries: ResourceTimingLike[] = [];
  const seenKeys = new Set<string>();
  let observerActive = false;

  const pushEntries = (list: ReadonlyArray<PerformanceEntry>) => {
    for (const raw of list) {
      const r = raw as PerformanceResourceTiming;
      const key = `${r.name}|${r.startTime}|${r.initiatorType ?? ''}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      seenEntries.push({
        name: r.name,
        initiatorType: r.initiatorType,
        transferSize: r.transferSize,
        encodedBodySize: r.encodedBodySize,
      });
    }
  };

  const emit = () => {
    onUpdate(
      computePrivacyAuditSnapshot(seenEntries, origin, {
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        observerActive,
      })
    );
  };

  // Seed with existing resource entries
  try {
    pushEntries(performance.getEntriesByType('resource'));
  } catch {
    // Non-fatal in restricted environments
  }

  let observer: PerformanceObserver | null = null;
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      observer = new PerformanceObserver((list) => {
        pushEntries(list.getEntries());
        emit();
      });
      observer.observe({ type: 'resource', buffered: true });
      observerActive = true;
    } catch {
      try {
        observer = new PerformanceObserver((list) => {
          pushEntries(list.getEntries());
          emit();
        });
        observer.observe({ entryTypes: ['resource'] });
        observerActive = true;
      } catch {
        observerActive = false;
      }
    }
  }

  const onNetworkChange = () => emit();
  window.addEventListener('online', onNetworkChange);
  window.addEventListener('offline', onNetworkChange);

  emit();

  return () => {
    if (observer) {
      try {
        observer.disconnect();
      } catch {}
    }
    window.removeEventListener('online', onNetworkChange);
    window.removeEventListener('offline', onNetworkChange);
  };
}
