import type { CancelGuide, Platform } from './types';

interface MerchantDirectGuide {
  cancelUrl?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  stepsEn: string[];
  stepsZh: string[];
  tipEn?: string;
  tipZh?: string;
}

const DIRECT_GUIDES: Record<string, MerchantDirectGuide> = {
  icloud: {
    cancelUrl: 'https://apps.apple.com/account/subscriptions',
    difficulty: 'easy',
    stepsEn: [
      'Open iPhone Settings → tap your Apple ID name at the top.',
      'Tap iCloud → Manage Account Storage → Change Storage Plan → Downgrade Options.',
      'Select Free (5 GB) or smaller tier and confirm with Face ID / password.',
    ],
    stepsZh: [
      '打开 iPhone「设置」→ 点击顶部 Apple ID 头像。',
      '进入「iCloud」→「管理账户储存空间」→「更改储存空间方案」→「降级选项」。',
      '选择免费 5GB 或更低档位，验证密码确认降级。',
    ],
    tipEn: 'Export or back up large photos locally before downgrading.',
    tipZh: '降级前建议先将大体积照片备份到本地硬盘。',
  },
  apple_services: {
    cancelUrl: 'https://apps.apple.com/account/subscriptions',
    difficulty: 'easy',
    stepsEn: [
      'Open iPhone Settings → tap Apple ID → Subscriptions.',
      'Inspect every active app subscription billed through Apple / Cloud on Guizhou.',
      'Tap the unwanted subscription → Cancel Subscription.',
    ],
    stepsZh: [
      '打开 iPhone「设置」→ 顶部 Apple ID →「订阅」。',
      '逐一核对通过 App Store / 云上贵州自动续费的项目。',
      '点开不需要的项目 → 点击底部「取消订阅」。',
    ],
  },
  wps: {
    cancelUrl: 'https://vip.wps.cn/',
    difficulty: 'medium',
    stepsEn: [
      'Cancel directly at the payment channel (WeChat / Alipay auto-debit) — faster than inside WPS.',
      'WeChat: Me → Services → Wallet → Payment Settings → Auto-Renewal → WPS → Close.',
      'Alipay: Me → Settings ⚙ → Payment Settings → Password-Free / Auto-Debit → WPS → Unbind.',
    ],
    stepsZh: [
      '直接从微信/支付宝扣费渠道解约，比在 WPS App 内找入口快 10 倍。',
      '微信路径：我 → 服务 → 钱包 → 支付设置 → 自动续费 → 找到「WPS/金山办公」→ 关闭扣费服务。',
      '支付宝路径：我的 → 右上角设置 ⚙ → 支付设置 → 自动扣款 → 找到「金山办公/WPS」→ 解约。',
    ],
    tipEn: 'Uninstalling WPS does NOT stop auto-renewal.',
    tipZh: '注意：卸载 App 不会停止自动扣款，必须解约代扣协议。',
  },
  iqiyi: {
    cancelUrl: 'https://vip.iqiyi.com/',
    difficulty: 'medium',
    stepsEn: [
      'WeChat: Me → Services → Wallet → Payment Settings → Auto-Renewal → iQIYI → Disable.',
      'Alipay: Me → Settings ⚙ → Payment Settings → Auto-Debit → iQIYI → Unbind.',
      'If billed via Apple ID, cancel inside iOS Settings → Apple ID → Subscriptions.',
    ],
    stepsZh: [
      '微信路径：我 → 服务 → 钱包 → 支付设置 → 自动续费 → 爱奇艺 → 关闭扣费服务。',
      '支付宝路径：我的 → 设置 ⚙ → 支付设置 → 自动扣款 → 爱奇艺 → 解约。',
      '若为苹果渠道扣款，请在 iPhone「设置 → Apple ID → 订阅」中取消。',
    ],
  },
  tencent_video: {
    cancelUrl: 'https://v.qq.com/',
    difficulty: 'medium',
    stepsEn: [
      'Check BOTH WeChat Pay AND Apple ID / Alipay — duplicate billing often hides across two channels.',
      'WeChat: Me → Services → Wallet → Payment Settings → Auto-Renewal → Tencent Video → Close.',
      'Apple ID: Settings → Apple ID → Subscriptions → Tencent Video → Cancel.',
    ],
    stepsZh: [
      '务必同时检查微信、支付宝和 Apple ID，视频会员极易跨渠道重复扣费！',
      '微信路径：我 → 服务 → 钱包 → 支付设置 → 自动续费 → 腾讯视频 → 关闭扣费。',
      'Apple ID 路径：iPhone 设置 → 顶部 Apple ID → 订阅 → 腾讯视频 → 取消订阅。',
    ],
  },
  baidu_netdisk: {
    cancelUrl: 'https://pan.baidu.com/buy/center',
    difficulty: 'medium',
    stepsEn: [
      'WeChat: Me → Services → Wallet → Payment Settings → Auto-Renewal → Baidu Netdisk → Close.',
      'Alipay: Me → Settings ⚙ → Payment Settings → Auto-Debit → Baidu Netdisk → Unbind.',
      'Verify in Baidu Netdisk App → My → Auto-Renewal Management that status shows Closed.',
    ],
    stepsZh: [
      '微信路径：我 → 服务 → 钱包 → 支付设置 → 自动续费 → 百度网盘 → 关闭扣费服务。',
      '支付宝路径：我的 → 设置 ⚙ → 支付设置 → 自动扣款 → 百度网盘 → 解约。',
      '完成后可在百度网盘 App「我的 → 自动续费管理」二次确认已关闭。',
    ],
  },
  quark_drive: {
    cancelUrl: 'https://pan.quark.cn/',
    difficulty: 'easy',
    stepsEn: [
      'Alipay: Me → Settings ⚙ → Payment Settings → Auto-Debit → Quark / UC → Unbind.',
      'WeChat: Me → Services → Wallet → Payment Settings → Auto-Renewal → Quark → Close.',
    ],
    stepsZh: [
      '支付宝路径：我的 → 设置 ⚙ → 支付设置 → 自动扣款 → 夸克/优视科技 → 解约。',
      '微信路径：我 → 服务 → 钱包 → 支付设置 → 自动续费 → 夸克网盘 → 关闭扣费。',
    ],
  },
  bilibili: {
    cancelUrl: 'https://account.bilibili.com/account/big/myPackage',
    difficulty: 'easy',
    stepsEn: [
      'Open Bilibili → Big Member Center → Auto-Renewal Management → Cancel Auto-Renewal.',
      'Also confirm removal inside WeChat / Alipay Auto-Debit list.',
    ],
    stepsZh: [
      '打开 B站 App → 我的 → 大会员 → 管理连续包月/包季 → 取消自动续费。',
      '同步在微信或支付宝「自动扣款」列表中确认协议已解除。',
    ],
  },
  netease_music: {
    cancelUrl: 'https://music.163.com/',
    difficulty: 'easy',
    stepsEn: [
      'WeChat / Alipay → Payment Settings → Auto-Debit → NetEase Cloud Music → Unbind.',
      'Or inside App: Member Center → Auto-Renewal Management → Close.',
    ],
    stepsZh: [
      '在微信或支付宝「支付设置 → 自动扣款」中找到网易云音乐并解约。',
      '也可在网易云 App「会员中心 → 管理自动续费」中关闭。',
    ],
  },
  camscanner: {
    cancelUrl: 'https://www.camscanner.com/',
    difficulty: 'medium',
    stepsEn: [
      'Cancel immediately via WeChat Auto-Renewal, Alipay Auto-Debit, or iOS Subscriptions.',
      'Watch out for low-price ¥1 trial subscriptions renewing into monthly/annual full rates.',
    ],
    stepsZh: [
      '通过微信自动续费、支付宝自动扣款或 iPhone「订阅」立即关闭扫描全能王续费协议。',
      '特别留意「首月/首周低价体验」自动转正式扣费的协议。',
    ],
  },
  jd_plus: {
    cancelUrl: 'https://plus.jd.com/',
    difficulty: 'easy',
    stepsEn: [
      'JD App → My → PLUS Member → Settings → Auto-Renewal Management → Close.',
    ],
    stepsZh: [
      '打开京东 App → 我的 → PLUS会员 → 右上角管理 → 自动续费管理 → 关闭自动续费。',
    ],
  },
  adobe: {
    cancelUrl: 'https://account.adobe.com/plans',
    difficulty: 'hard',
    stepsEn: [
      'Go to account.adobe.com/plans → Manage Plan → Cancel your plan.',
      'Warning: Adobe may quote an Early Termination Fee on annual-billed-monthly plans.',
      'Workaround: Switch to a cheaper plan first (resets 14-day refund window), then cancel within 14 days for $0 fee.',
    ],
    stepsZh: [
      '打开 account.adobe.com/plans → Manage Plan → Cancel your plan。',
      '注意：Adobe 按月付费的年约计划可能提示提前违约金。',
      '避坑技巧：可先切换方案触发新 14 天冷静期，或联系在线客服要求免除违约金取消。',
    ],
    tipEn: 'Ask live chat support politely to waive early termination fee if prompted.',
    tipZh: '若遇到违约金拦截，直接找客服通常可协商免除。',
  },
  netflix: {
    cancelUrl: 'https://www.netflix.com/cancelplan',
    difficulty: 'easy',
    stepsEn: [
      'Visit netflix.com/cancelplan while signed in.',
      'Click Finish Cancellation — access remains active until end of current cycle.',
    ],
    stepsZh: [
      '登录后直接访问 netflix.com/cancelplan。',
      '点击确认取消，当前账期结束前仍可继续观看。',
    ],
  },
  spotify: {
    cancelUrl: 'https://www.spotify.com/account/subscription/',
    difficulty: 'easy',
    stepsEn: [
      'Open spotify.com/account/subscription/ in a browser (in-app cancel is hidden on iOS).',
      'Select Change Plan → Scroll down → Cancel Premium.',
    ],
    stepsZh: [
      '在浏览器打开 spotify.com/account/subscription/（iOS App 内无法直接退订）。',
      '选择更改方案 → 滚动到底部 → 点击取消 Premium。',
    ],
  },
  youtube_premium: {
    cancelUrl: 'https://www.youtube.com/paid_memberships',
    difficulty: 'easy',
    stepsEn: [
      'Go to youtube.com/paid_memberships → Manage Membership → Deactivate → Continue to Cancel.',
    ],
    stepsZh: [
      '打开 youtube.com/paid_memberships → 管理会员资格 → 停用 → 继续取消。',
    ],
  },
  openai: {
    cancelUrl: 'https://chatgpt.com/#settings/Subscription',
    difficulty: 'easy',
    stepsEn: [
      'Open ChatGPT → Profile → Settings → Subscription → Manage → Cancel Plan.',
    ],
    stepsZh: [
      '打开 ChatGPT → 左下角头像 → 设置 → 订阅 → 管理 → 取消订阅。',
    ],
  },
  anthropic_claude: {
    cancelUrl: 'https://claude.ai/settings/billing',
    difficulty: 'easy',
    stepsEn: [
      'Open claude.ai/settings/billing → Cancel Subscription.',
    ],
    stepsZh: [
      '打开 claude.ai/settings/billing → 点击取消订阅。',
    ],
  },
  dropbox: {
    cancelUrl: 'https://www.dropbox.com/account/plan',
    difficulty: 'medium',
    stepsEn: [
      'Check if billed BOTH directly at dropbox.com/account/plan AND via Apple App Store Subscriptions.',
      'Cancel the duplicate channel first, then downgrade your primary plan if no longer needed.',
    ],
    stepsZh: [
      '请同时核查 dropbox.com/account/plan 官网账单与 Apple App Store 订阅，防止双端重复扣费。',
      '优先取消重复扣费渠道，再按需降级主账号方案。',
    ],
  },
  linkedin: {
    cancelUrl: 'https://www.linkedin.com/mypreferences/d/manage-subscription',
    difficulty: 'medium',
    stepsEn: [
      'Visit LinkedIn Premium Subscription settings → Cancel subscription → Continue to cancel.',
      'Decline retention discount popups until you see the final confirmation email.',
    ],
    stepsZh: [
      '访问 LinkedIn 会员管理页面 → 点击取消订阅 → 跳过挽留弹窗直到收到确认邮件。',
    ],
  },
  nytimes: {
    cancelUrl: 'https://myaccount.nytimes.com/seg/subscription',
    difficulty: 'hard',
    stepsEn: [
      'Open myaccount.nytimes.com/seg/subscription → Cancel your subscription.',
      'Decline promotional retention offers until final cancellation confirmation appears.',
    ],
    stepsZh: [
      '访问 myaccount.nytimes.com/seg/subscription → 点击取消订阅，跳过挽留折扣直至最终确认。',
    ],
  },
  amazon_prime: {
    cancelUrl: 'https://www.amazon.com/mc/pipelines/cancel',
    difficulty: 'medium',
    stepsEn: [
      'Open Amazon Prime Membership → Manage Membership → End Membership.',
      'Click through the 3 confirmation screens until End Now / End on Renewal Date is confirmed.',
    ],
    stepsZh: [
      '打开 Amazon Prime 会员管理 → 点击「结束会员资格」，连续确认三步直至完成。',
    ],
  },
  notion: {
    cancelUrl: 'https://www.notion.so/my-account',
    difficulty: 'easy',
    stepsEn: [
      'Open Notion → Settings & Members → Billing → Change Plan → Downgrade to Free.',
    ],
    stepsZh: [
      '打开 Notion → Settings & Members → Billing → 更改方案 → 降级至免费版。',
    ],
  },
  onepassword: {
    cancelUrl: 'https://my.1password.com/billing',
    difficulty: 'easy',
    stepsEn: [
      'Sign in at my.1password.com/billing → Freeze or Cancel Subscription.',
    ],
    stepsZh: [
      '登录 my.1password.com/billing → 管理订阅 → 冻结或取消自动续费。',
    ],
  },
};

export function getCancelGuide(merchantId: string, platforms: Platform[]): CancelGuide {
  const direct = DIRECT_GUIDES[merchantId];
  const hasWeChat = platforms.includes('wechat');
  const hasAlipay = platforms.includes('alipay');
  const hasApple = platforms.includes('apple_card') || merchantId.startsWith('apple') || merchantId === 'icloud';

  if (direct) {
    const channelNamesEn: string[] = [];
    const channelNamesZh: string[] = [];
    if (hasWeChat) {
      channelNamesEn.push('WeChat Auto-Renewal');
      channelNamesZh.push('微信自动续费');
    }
    if (hasAlipay) {
      channelNamesEn.push('Alipay Auto-Debit');
      channelNamesZh.push('支付宝免密扣款');
    }
    if (hasApple) {
      channelNamesEn.push('Apple ID');
      channelNamesZh.push('Apple ID 订阅');
    }
    if (channelNamesEn.length === 0) {
      channelNamesEn.push('Direct Billing Portal');
      channelNamesZh.push('官方账单中心');
    }

    return {
      merchantId,
      channelTitleEn: channelNamesEn.join(' · '),
      channelTitleZh: channelNamesZh.join(' · '),
      stepsEn: direct.stepsEn,
      stepsZh: direct.stepsZh,
      cancelUrl: direct.cancelUrl,
      difficulty: direct.difficulty,
      tipEn: direct.tipEn,
      tipZh: direct.tipZh,
    };
  }

  // Fallback platform-specific guides
  if (hasWeChat && hasAlipay) {
    return {
      merchantId,
      channelTitleEn: 'WeChat Pay + Alipay Dual Auto-Debit',
      channelTitleZh: '微信支付 + 支付宝 双渠道免密解约',
      difficulty: 'medium',
      stepsEn: [
        'WeChat: Me → Services → Wallet → Payment Settings → Auto-Renewal → locate merchant → Disable.',
        'Alipay: Me → Settings ⚙ → Payment Settings → Password-Free / Auto-Debit → locate merchant → Unbind.',
        'Check Apple ID Subscriptions as well if you use an iPhone.',
      ],
      stepsZh: [
        '微信：我 → 服务 → 钱包 → 支付设置 → 自动续费 → 找到该商户 → 关闭扣费服务。',
        '支付宝：我的 → 右上角设置 ⚙ → 支付设置 → 免密支付/自动扣款 → 找到该商户 → 解约。',
        '如使用 iPhone，建议同步排查「设置 → Apple ID → 订阅」。',
      ],
    };
  }

  if (hasWeChat) {
    return {
      merchantId,
      channelTitleEn: 'WeChat Pay Auto-Renewal Path',
      channelTitleZh: '微信支付 · 自动续费关闭路径',
      difficulty: 'easy',
      stepsEn: [
        'Open WeChat → Me → Services → Wallet.',
        'Tap Payment Settings → Auto-Renewal / Password-Free Payment.',
        'Select this merchant → Tap "Close Auto-Debit Service" (关闭扣费服务).',
      ],
      stepsZh: [
        '打开微信 →「我」→「服务」→「钱包」。',
        '点击底部「支付设置」→「自动续费」（及「免密支付」）。',
        '找到该商户扣费协议 → 点击「关闭扣费服务」即可彻底阻断续费。',
      ],
    };
  }

  if (hasAlipay) {
    return {
      merchantId,
      channelTitleEn: 'Alipay Password-Free / Auto-Debit Path',
      channelTitleZh: '支付宝 · 免密支付 / 自动扣款关闭路径',
      difficulty: 'easy',
      stepsEn: [
        'Open Alipay → Me → top-right Settings (⚙).',
        'Tap Payment Settings → Password-Free Payment / Auto-Debit.',
        'Find this merchant → Tap "Unbind / Close Service" (关闭服务/解约).',
      ],
      stepsZh: [
        '打开支付宝 →「我的」→ 右上角「设置 ⚙」。',
        '进入「支付设置」→「免密支付/自动扣款」。',
        '找到对应商户 → 点击「关闭服务 / 解约」。',
      ],
    };
  }

  return {
    merchantId,
    channelTitleEn: 'Card Issuer & Merchant Billing Portal',
    channelTitleZh: '信用卡发卡行 / 商户官网退订指引',
    difficulty: 'medium',
    stepsEn: [
      'Sign into the merchant account billing settings and cancel auto-renewal.',
      'Save the cancellation confirmation email/ID as proof.',
      'If the merchant hides cancellation, lock or block recurring charges for this merchant inside your card app.',
    ],
    stepsZh: [
      '登录该商户官网的「账户与账单 (Billing)」页面取消自动续费。',
      '保留退订确认邮件或截图作为凭证。',
      '若商户刻意隐藏退订入口，可直接在银行/信用卡 App 中关闭该商户的定期授权扣款。',
    ],
  };
}

export function listAllCancelPlaybooks(): Array<{ merchantId: string; guide: CancelGuide }> {
  return Object.keys(DIRECT_GUIDES).map((merchantId) => ({
    merchantId,
    guide: getCancelGuide(merchantId, []),
  }));
}
