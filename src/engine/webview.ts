export const IN_APP_WEBVIEW_PATTERN = /MicroMessenger|XiaoHongShu|xhs|QQ\/|Weibo|Lark/i;

export interface InAppWebViewStatus {
  isInAppWebView: boolean;
  forcedByQuery: boolean;
  appId: 'wechat' | 'xhs' | 'qq' | 'weibo' | 'lark' | 'generic' | null;
  appNameEn: string;
  appNameZh: string;
}

export function detectInAppWebView(
  userAgent?: string,
  search?: string
): InAppWebViewStatus {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  const query =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search || ''
        : '';

  const forcedByQuery = new URLSearchParams(query).get('webview') === '1';
  const matchedUa = IN_APP_WEBVIEW_PATTERN.test(ua);

  if (!matchedUa && !forcedByQuery) {
    return {
      isInAppWebView: false,
      forcedByQuery: false,
      appId: null,
      appNameEn: '',
      appNameZh: '',
    };
  }

  if (/MicroMessenger/i.test(ua)) {
    return { isInAppWebView: true, forcedByQuery, appId: 'wechat', appNameEn: 'WeChat', appNameZh: '微信' };
  }
  if (/XiaoHongShu|xhs/i.test(ua)) {
    return { isInAppWebView: true, forcedByQuery, appId: 'xhs', appNameEn: 'Xiaohongshu', appNameZh: '小红书' };
  }
  if (/QQ\//i.test(ua)) {
    return { isInAppWebView: true, forcedByQuery, appId: 'qq', appNameEn: 'QQ', appNameZh: 'QQ' };
  }
  if (/Weibo/i.test(ua)) {
    return { isInAppWebView: true, forcedByQuery, appId: 'weibo', appNameEn: 'Weibo', appNameZh: '微博' };
  }
  if (/Lark/i.test(ua)) {
    return { isInAppWebView: true, forcedByQuery, appId: 'lark', appNameEn: 'Lark', appNameZh: '飞书' };
  }

  return {
    isInAppWebView: true,
    forcedByQuery,
    appId: 'generic',
    appNameEn: 'In-App Browser',
    appNameZh: '内置浏览器',
  };
}

export interface LaunchQueueFileHandleLike {
  kind?: string;
  getFile?: () => Promise<File>;
}

export interface LaunchParamsLike {
  files?: ReadonlyArray<LaunchQueueFileHandleLike>;
}

export interface LaunchQueueLike {
  setConsumer: (consumer: (launchParams: LaunchParamsLike) => void | Promise<void>) => void;
}

export function registerLaunchQueueConsumer(
  onFiles: (files: File[]) => void | Promise<void>,
  win?: { launchQueue?: LaunchQueueLike }
): boolean {
  const target =
    win ??
    (typeof window !== 'undefined'
      ? (window as unknown as { launchQueue?: LaunchQueueLike })
      : undefined);

  if (!target?.launchQueue?.setConsumer) {
    return false;
  }

  target.launchQueue.setConsumer(async (launchParams) => {
    const handles = launchParams?.files;
    if (!handles || handles.length === 0) return;

    const loaded: File[] = [];
    for (const handle of handles) {
      if (handle && (handle.kind === undefined || handle.kind === 'file') && typeof handle.getFile === 'function') {
        try {
          loaded.push(await handle.getFile());
        } catch {
          // Skip inaccessible file handle gracefully
        }
      }
    }

    if (loaded.length > 0) {
      await onFiles(loaded);
    }
  });

  return true;
}
