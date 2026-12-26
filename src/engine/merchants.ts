import type { MerchantCategory } from './types';

export interface MerchantAliasEntry {
  id: string;
  nameEn: string;
  nameZh: string;
  category: MerchantCategory;
  knownSubscription: boolean;
  patterns: RegExp[];
}

export const MERCHANT_DICTIONARY: MerchantAliasEntry[] = [
  // === Apple Ecosystem (granular where description clarifies, unified otherwise) ===
  {
    id: 'icloud',
    nameEn: 'iCloud+ Storage',
    nameZh: 'iCloud+ 云存储',
    category: 'cloud',
    knownSubscription: true,
    patterns: [
      /icloud/i,
      /云上贵州.*(?:icloud|云存储|存储空间|50gb|200gb|2tb)/i,
      /apple\.com\/bill.*icloud/i,
    ],
  },
  {
    id: 'apple_music',
    nameEn: 'Apple Music',
    nameZh: 'Apple Music 音乐',
    category: 'music_audio',
    knownSubscription: true,
    patterns: [/apple\s*music/i, /itunes.*music/i],
  },
  {
    id: 'apple_one',
    nameEn: 'Apple One',
    nameZh: 'Apple One 会员',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/apple\s*one/i],
  },

  // === CN Streaming & Video ===
  {
    id: 'iqiyi',
    nameEn: 'iQIYI VIP',
    nameZh: '爱奇艺 VIP',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/爱奇艺/i, /iqiyi/i],
  },
  {
    id: 'tencent_video',
    nameEn: 'Tencent Video VIP',
    nameZh: '腾讯视频 VIP',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/腾讯视频/, /超级影视\s*vip/i, /云视听极光/, /tencent\s*video/i],
  },
  {
    id: 'bilibili',
    nameEn: 'Bilibili Big Member',
    nameZh: '哔哩哔哩大会员',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/哔哩哔哩/, /b站大会员/i, /bilibili/i, /上海宽娱数码/],
  },
  {
    id: 'youku',
    nameEn: 'Youku VIP',
    nameZh: '优酷 VIP',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/优酷/, /酷喵/, /合一网络/, /youku/i],
  },
  {
    id: 'mango_tv',
    nameEn: 'Mango TV VIP',
    nameZh: '芒果TV 会员',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/芒果tv/i, /芒果会员/, /快乐阳光/],
  },

  // === CN Cloud & Productivity ===
  {
    id: 'wps',
    nameEn: 'WPS Office VIP',
    nameZh: 'WPS 超级会员 (金山办公)',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/wps/i, /金山办公/, /珠海金山/, /稻壳会员/],
  },
  {
    id: 'baidu_netdisk',
    nameEn: 'Baidu Netdisk SVIP',
    nameZh: '百度网盘超级会员',
    category: 'cloud',
    knownSubscription: true,
    patterns: [/百度网盘/, /百度云盘/, /baidu\s*(?:netdisk|pan)/i, /北京百度网讯.*(?:网盘|会员)/],
  },
  {
    id: 'quark_drive',
    nameEn: 'Quark Cloud Drive',
    nameZh: '夸克网盘 SVIP',
    category: 'cloud',
    knownSubscription: true,
    patterns: [/夸克/, /quark/i, /优视科技.*(?:网盘|会员|夸克)/],
  },
  {
    id: 'aliyun_drive',
    nameEn: 'Alibaba Cloud Drive',
    nameZh: '阿里云盘会员',
    category: 'cloud',
    knownSubscription: true,
    patterns: [/阿里云盘/, /aliyun\s*drive/i],
  },
  {
    id: 'camscanner',
    nameEn: 'CamScanner VIP',
    nameZh: '扫描全能王 VIP',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/扫描全能王/, /合合信息/, /camscanner/i],
  },
  {
    id: 'capcut_jianying',
    nameEn: 'CapCut / Jianying VIP',
    nameZh: '剪映 VIP',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/剪映/, /capcut/i, /脸萌科技/],
  },
  {
    id: 'meitu_xingtu',
    nameEn: 'Meitu / Xingtu VIP',
    nameZh: '美图秀秀 / 醒图 VIP',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/醒图/, /美图秀秀/, /轻颜/, /美图会员/, /meitu/i],
  },
  {
    id: 'evernote_yinxiang',
    nameEn: 'Yinxiang / Evernote',
    nameZh: '印象笔记 VIP',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/印象笔记/, /evernote/i],
  },

  // === CN Music, Audio & Reading ===
  {
    id: 'netease_music',
    nameEn: 'NetEase Cloud Music VIP',
    nameZh: '网易云音乐黑胶 VIP',
    category: 'music_audio',
    knownSubscription: true,
    patterns: [/网易云音乐/, /黑胶vip/i, /杭州网易云音乐/],
  },
  {
    id: 'qq_music',
    nameEn: 'QQ Music Green Diamond',
    nameZh: 'QQ音乐豪华绿钻',
    category: 'music_audio',
    knownSubscription: true,
    patterns: [/qq音乐/i, /豪华绿钻/, /腾讯音乐/],
  },
  {
    id: 'ximalaya',
    nameEn: 'Ximalaya VIP',
    nameZh: '喜马拉雅 VIP',
    category: 'music_audio',
    knownSubscription: true,
    patterns: [/喜马拉雅/, /喜马vip/i, /ximalaya/i],
  },
  {
    id: 'zhihu_yanxuan',
    nameEn: 'Zhihu Yanxuan VIP',
    nameZh: '知乎盐选会员',
    category: 'news_reading',
    knownSubscription: true,
    patterns: [/知乎盐选/, /知乎会员/, /智者天下.*(?:盐选|会员)/],
  },
  {
    id: 'weread',
    nameEn: 'WeRead Unlimited',
    nameZh: '微信读书无限卡',
    category: 'news_reading',
    knownSubscription: true,
    patterns: [/微信读书/, /weread/i],
  },
  {
    id: 'dedao',
    nameEn: 'Dedao Membership',
    nameZh: '得到会员',
    category: 'news_reading',
    knownSubscription: true,
    patterns: [/得到app/i, /得到会员/, /思维造物/],
  },

  // === CN Shopping, Life & Telecom ===
  {
    id: 'jd_plus',
    nameEn: 'JD PLUS Membership',
    nameZh: '京东 PLUS 会员',
    category: 'membership_shopping',
    knownSubscription: true,
    patterns: [/京东\s*plus/i, /jd\s*plus/i, /plus会员.*京东/i],
  },
  {
    id: 'taobao_88vip',
    nameEn: 'Taobao 88VIP',
    nameZh: '淘宝 88VIP',
    category: 'membership_shopping',
    knownSubscription: true,
    patterns: [/88vip/i, /淘宝.*88/],
  },
  {
    id: 'meituan_vip',
    nameEn: 'Meituan Shenhuiyuan',
    nameZh: '美团神会员',
    category: 'membership_shopping',
    knownSubscription: true,
    patterns: [/美团.*(?:会员|神会员|外卖会员)/, /三快在线.*会员/],
  },
  {
    id: 'eleme_vip',
    nameEn: 'Ele.me Chihuoka',
    nameZh: '饿了么吃货卡',
    category: 'membership_shopping',
    knownSubscription: true,
    patterns: [/饿了么.*(?:吃货卡|会员)/, /超级吃货卡/],
  },
  {
    id: 'keep_vip',
    nameEn: 'Keep Membership',
    nameZh: 'Keep 会员',
    category: 'fitness_life',
    knownSubscription: true,
    patterns: [/keep会员/i, /北京卡路里科技/],
  },
  {
    id: 'telecom_addon',
    nameEn: 'Carrier Value-Added Add-on',
    nameZh: '运营商增值包 (咪咕/彩铃/云盘)',
    category: 'telecom_utility',
    knownSubscription: true,
    patterns: [/咪咕/, /视频彩铃/, /移动云盘/, /联通沃云盘/, /天翼云盘/, /增值业务包/],
  },

  // === Global Streaming & Media ===
  {
    id: 'netflix',
    nameEn: 'Netflix',
    nameZh: 'Netflix 奈飞',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/netflix/i],
  },
  {
    id: 'spotify',
    nameEn: 'Spotify Premium',
    nameZh: 'Spotify 音乐',
    category: 'music_audio',
    knownSubscription: true,
    patterns: [/spotify/i],
  },
  {
    id: 'youtube_premium',
    nameEn: 'YouTube Premium',
    nameZh: 'YouTube Premium',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/youtube\s*(?:premium|tv|music)?/i, /google\s*\*?\s*youtube/i],
  },
  {
    id: 'disney_plus',
    nameEn: 'Disney+',
    nameZh: 'Disney+ 流媒体',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/disney\s*\+/i, /disneyplus/i],
  },
  {
    id: 'hbo_max',
    nameEn: 'Max (HBO)',
    nameZh: 'Max (HBO)',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/hbo\s*max/i, /help\.max\.com/i, /\bmax\.com\b/i],
  },
  {
    id: 'hulu',
    nameEn: 'Hulu',
    nameZh: 'Hulu 流媒体',
    category: 'streaming',
    knownSubscription: true,
    patterns: [/\bhulu\b/i],
  },

  // === Global AI, Dev & SaaS ===
  {
    id: 'openai',
    nameEn: 'ChatGPT / OpenAI',
    nameZh: 'ChatGPT / OpenAI 订阅',
    category: 'ai_dev',
    knownSubscription: true,
    patterns: [/openai/i, /chatgpt/i],
  },
  {
    id: 'anthropic_claude',
    nameEn: 'Claude Pro (Anthropic)',
    nameZh: 'Claude Pro (Anthropic)',
    category: 'ai_dev',
    knownSubscription: true,
    patterns: [/anthropic/i, /claude\.ai/i],
  },
  {
    id: 'cursor_ai',
    nameEn: 'Cursor Pro',
    nameZh: 'Cursor AI 订阅',
    category: 'ai_dev',
    knownSubscription: true,
    patterns: [/cursor\.sh/i, /cursor\s*ai/i, /anysphere/i],
  },
  {
    id: 'github',
    nameEn: 'GitHub / Copilot',
    nameZh: 'GitHub / Copilot',
    category: 'ai_dev',
    knownSubscription: true,
    patterns: [/github/i],
  },
  {
    id: 'adobe',
    nameEn: 'Adobe Creative Cloud',
    nameZh: 'Adobe Creative Cloud',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/adobe/i],
  },
  {
    id: 'dropbox',
    nameEn: 'Dropbox',
    nameZh: 'Dropbox 云盘',
    category: 'cloud',
    knownSubscription: true,
    patterns: [/dropbox/i],
  },
  {
    id: 'google_one',
    nameEn: 'Google One',
    nameZh: 'Google One 云存储',
    category: 'cloud',
    knownSubscription: true,
    patterns: [/google\s*one/i, /google\s*\*?\s*storage/i],
  },
  {
    id: 'notion',
    nameEn: 'Notion',
    nameZh: 'Notion 笔记',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/notion(?:\s*labs|\.so)?/i],
  },
  {
    id: 'onepassword',
    nameEn: '1Password',
    nameZh: '1Password 密码管理',
    category: 'finance_security',
    knownSubscription: true,
    patterns: [/1password/i, /agilebits/i],
  },
  {
    id: 'figma',
    nameEn: 'Figma',
    nameZh: 'Figma 设计协作',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/\bfigma\b/i],
  },
  {
    id: 'canva',
    nameEn: 'Canva Pro',
    nameZh: 'Canva 可画 Pro',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/\bcanva\b/i, /可画/],
  },
  {
    id: 'microsoft_365',
    nameEn: 'Microsoft 365',
    nameZh: 'Microsoft 365',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/microsoft\s*365/i, /msft\s*\*?\s*e\d/i, /office\s*365/i, /微软365/],
  },
  {
    id: 'linkedin',
    nameEn: 'LinkedIn Premium',
    nameZh: 'LinkedIn 领英会员',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/linkedin/i, /领英/],
  },
  {
    id: 'amazon_prime',
    nameEn: 'Amazon Prime',
    nameZh: 'Amazon Prime 会员',
    category: 'membership_shopping',
    knownSubscription: true,
    patterns: [/amazon\s*prime/i, /amzn\s*prime/i, /prime\s*member/i, /prime\s*video/i],
  },
  {
    id: 'nytimes',
    nameEn: 'New York Times',
    nameZh: '纽约时报 NYTimes',
    category: 'news_reading',
    knownSubscription: true,
    patterns: [/nytimes/i, /new\s*york\s*times/i, /nyt\s*digital/i],
  },
  {
    id: 'audible',
    nameEn: 'Audible',
    nameZh: 'Audible 有声书',
    category: 'music_audio',
    knownSubscription: true,
    patterns: [/\baudible\b/i],
  },
  {
    id: 'duolingo',
    nameEn: 'Duolingo Super',
    nameZh: '多邻国 Super',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/duolingo/i, /多邻国/],
  },
  {
    id: 'nordvpn',
    nameEn: 'NordVPN',
    nameZh: 'NordVPN',
    category: 'finance_security',
    knownSubscription: true,
    patterns: [/nordvpn/i, /nord\s*security/i],
  },
  {
    id: 'vercel',
    nameEn: 'Vercel Pro',
    nameZh: 'Vercel Pro',
    category: 'ai_dev',
    knownSubscription: true,
    patterns: [/\bvercel\b/i],
  },
  {
    id: 'slack',
    nameEn: 'Slack',
    nameZh: 'Slack',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/\bslack\b/i],
  },
  {
    id: 'zoom',
    nameEn: 'Zoom Pro',
    nameZh: 'Zoom 会议',
    category: 'productivity',
    knownSubscription: true,
    patterns: [/zoom\.us/i, /zoom\s*video/i],
  },
  {
    id: 'strava',
    nameEn: 'Strava Subscription',
    nameZh: 'Strava 运动会员',
    category: 'fitness_life',
    knownSubscription: true,
    patterns: [/\bstrava\b/i],
  },
  {
    id: 'gym_membership',
    nameEn: 'Gym / Fitness Club',
    nameZh: '健身房月卡',
    category: 'fitness_life',
    knownSubscription: true,
    patterns: [/planet\s*fitness/i, /equinox/i, /la\s*fitness/i, /乐刻运动/, /超级猩猩.*卡/],
  },
  // Generic billing gateways placed LAST so specific merchants billed via Apple.com/bill or 云上贵州 resolve to the actual service!
  {
    id: 'apple_services',
    nameEn: 'Apple Services (App Store / iTunes)',
    nameZh: 'Apple 服务 (云上贵州 / App Store)',
    category: 'cloud',
    knownSubscription: true,
    patterns: [
      /apple\.com\/bill/i,
      /apple\s*services/i,
      /itunes/i,
      /app\s*store/i,
      /云上贵州/,
      /苹果软件/,
    ],
  },
];

export interface ResolvedMerchant {
  id: string;
  canonical: string;
  nameEn: string;
  nameZh: string;
  category: MerchantCategory;
  knownSubscription: boolean;
}

/**
 * Resolves a raw merchant string + transaction description into a deterministic canonical merchant.
 */
export function resolveMerchant(merchantRaw: string, description = ''): ResolvedMerchant {
  const combined = `${merchantRaw} ${description}`.trim();

  for (const entry of MERCHANT_DICTIONARY) {
    if (entry.patterns.some((re) => re.test(combined))) {
      return {
        id: entry.id,
        canonical: entry.id,
        nameEn: entry.nameEn,
        nameZh: entry.nameZh,
        category: entry.category,
        knownSubscription: entry.knownSubscription,
      };
    }
  }

  const cleaned = cleanUnknownMerchantName(merchantRaw || description || 'Unknown Merchant');
  const slug = slugifyMerchant(cleaned);
  return {
    id: `m_${slug}`,
    canonical: `m_${slug}`,
    nameEn: cleaned,
    nameZh: cleaned,
    category: inferCategoryFromText(combined),
    knownSubscription: hasSubscriptionCue(combined),
  };
}

export function cleanUnknownMerchantName(raw: string): string {
  let s = raw.trim();
  // Strip payment processor prefixes & noise suffixes
  s = s.replace(/^(?:POS|ACH|SQ\s*\*|TST\s*\*|PAYPAL\s*\*|PP\*|SP\s+|APLPAY\s+|微信支付-|支付宝-)/i, '');
  s = s.replace(/\s*\*+\s*[A-Z0-9]{4,}$/i, '');
  s = s.replace(/\s+#\d{2,}\b/g, '');
  s = s.replace(/\s+\d{4,}$/g, '');
  s = s.replace(/[-_（(](?:自动续费|连续包月|连续包季|连续包年|免密扣款|代扣|RECURRING|AUTOPAY)[）)]?/gi, '');
  s = s.replace(/\s{2,}/g, ' ').trim();
  return s || raw.trim() || 'Unknown';
}

function slugifyMerchant(name: string): string {
  const lowered = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return lowered.slice(0, 48) || 'unknown';
}

export function hasSubscriptionCue(text: string): boolean {
  return /(?:自动续费|连续包月|连续包季|连续包年|免密|代扣|月卡|季卡|年卡|会员|VIP|SVIP|订阅|subscription|recurring|autopay|membership|monthly\s*plan|annual\s*plan|renewal|pro\s*plan|plus\s*plan)/i.test(
    text
  );
}

export function hasAnnualCue(text: string): boolean {
  return /(?:年卡|年度会员|连续包年|包年|年费|annual|yearly|12\s*month|88vip|plus会员|prime\s*annual)/i.test(
    text
  );
}

function inferCategoryFromText(text: string): MerchantCategory {
  if (/(?:视频|影视|电影|tv|stream|cinema)/i.test(text)) return 'streaming';
  if (/(?:云盘|网盘|cloud|storage|drive|backup|icloud)/i.test(text)) return 'cloud';
  if (/(?:音乐|听书|音频|music|podcast|audio)/i.test(text)) return 'music_audio';
  if (/(?:ai|gpt|copilot|api|server|hosting|domain|dev)/i.test(text)) return 'ai_dev';
  if (/(?:办公|笔记|文档|扫描|效率|office|docs|workspace)/i.test(text)) return 'productivity';
  if (/(?:健身|运动|瑜伽|gym|fitness|health)/i.test(text)) return 'fitness_life';
  if (/(?:阅读|杂志|报|news|times|journal|book)/i.test(text)) return 'news_reading';
  if (/(?:移动|联通|电信|宽带|彩铃|telecom|carrier)/i.test(text)) return 'telecom_utility';
  if (/(?:安全|vpn|密码|保险|security|password)/i.test(text)) return 'finance_security';
  return 'other';
}
