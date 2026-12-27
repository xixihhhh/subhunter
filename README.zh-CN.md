<div align="center">

<img src="docs/assets/social-preview.png" alt="SubHunter 刺客猎手 — 100% 本地离线订阅刺客与悄然涨价雷达" width="100%" />

# SubHunter 刺客猎手

**100% 本地离线运行的「订阅刺客」与「悄然涨价」审计雷达 —— 专为微信支付 / 支付宝加密 `.zip`（与 `.xlsx` / `.csv`）及海外银行信用卡 CSV 账单打造。**

*可安装离线桌面 PWA · 加密 `.zip` 直接本地解密 · 浏览器外部请求记录 · 零银行密码 · 纯确定性 TypeScript 金融引擎*

[![在线离线版 PWA](https://img.shields.io/badge/在线打开_纯本地_PWA-GitHub_Pages-0C0C0E?style=flat-square)](https://xixihhhh.github.io/subhunter/)
[![CI](https://img.shields.io/github/actions/workflow/status/xixihhhh/subhunter/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/xixihhhh/subhunter/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/subhunter?style=flat-square&color=DC2626)](https://github.com/xixihhhh/subhunter/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D?style=flat-square)](LICENSE)

[**立即打开离线 PWA →**](https://xixihhhh.github.io/subhunter/) &nbsp;·&nbsp; [**English Documentation (README.md)**](README.md) &nbsp;·&nbsp; [**CLI 命令行使用**](#cli-命令行用法) &nbsp;·&nbsp; [**llms.txt**](docs/llms.txt)

</div>

---

## 实机交互演示

<img src="docs/assets/demo.gif" alt="SubHunter v0.2.0 实机演示：检出红色刺客陷阱、勾选已斩杀实时累加省回金额、年度品类分布图与隐私脱敏战报" width="100%" />

---

## v0.5.0 原生账单与日历导出

| CSV 预设 | 识别与处理方式 |
| --- | --- |
| 招商银行 | 借记卡按交易金额、对手信息识别，信用卡按交易日、记账日、人民币金额和卡号末四位识别。仅含月日时需要账期信息。 |
| 工商银行 | 支持收支分列和带符号金额，识别紧凑日期与交易时间。外币消费优先使用记账金额和记账币种。 |
| [PayPal 活动明细](https://developer.paypal.com/reports/activity-download/) | 识别日期、时间、时区、商户、类型、状态、币种、Gross 与 Net。优先取 Gross，跳过 Pending 和 Denied，用原交易号核对退款。 |

中文账单支持 UTF-8、GBK/GB18030 以及带千分位的引号金额。[测试样本](./tests/fixtures)均为合成数据。历史报告以账期末为基准。「续费」页按今天推算下一次扣款，自动排除已标记取消的订阅。可以导出年付和试用转正、全部风险项、所有活跃订阅或仅一项。把 [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.html) 日历文件导入日历应用，每项包含预计金额、退订提示，以及提前 7 天和 1 天的两次提醒。实际通知受日历应用设置影响。

```sh
subhunter scan ./bills --format ics --ics-scope annual-trial --lang zh --out renewals.ics
subhunter scan ./bills --format ics --ics-scope traps --lang zh --out flagged.ics
subhunter scan ./bills --format ics --subscription iqiyi --lang zh --out one.ics
```

## v0.4.0 核心升级亮点

- **自定义本地规则引擎（`src/engine/custom-rules.ts` + 规则抽屉 `R`）**：直接在界面中精修真实世界的各种边缘账单 ——
  1. **商户合并 / 别名映射**（例如把 `"APPLE.COM/BILL"` + `"Apple Services"` 合并为 `"Apple Services"`）；
  2. **一键忽略误报**（如房租、每周工作餐等非订阅周期支出）；
  3. **手动标周期**（在卡片行或全量账单中将任意商户强制标记为 **月付 / 季付 / 年付**）；
  4. 自动保存至本地 `localStorage`，支持 **一键导出 / 导入 `subhunter-rules.json`**（100% 纯本地，零云端）。
- **多币种折合总览 + 未来 30 天将扣款预测条 + 一键完整 CSV / Markdown 审计导出（`src/engine/currency-export.ts`）**：将 `CNY / USD / EUR / HKD / JPY / GBP` 多币种订阅按透明可手动编辑的**离线汇率**（零网络请求）自动折合为用户所选基准币种，首屏直观展示 **「未来 30 天将扣款」** 明细条，并支持一键导出 **完整审计 CSV（UTF-8 BOM Excel 防乱码）** 与 **Markdown 审计报告**。
- **内置浏览器引导条、PWA 文件关联与 `Ctrl+V` 剪贴板粘贴**：自动检测微信/小红书/QQ/微博/飞书内置浏览器，支持系统文件关联打开 `.csv`/`.xlsx`/`.zip` 及从 Excel/Numbers 直接复制粘贴表格数据。
- **防劫持官方 GitHub Release CLI 安装包（`.tgz`）**：官方发版提供 `https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz`。

<details>
<summary>历史版本亮点 (v0.3.0 & v0.2.0)</summary>

- **微信 / 支付宝加密 `.zip` 直接本地解密**：直接拖入微信/支付宝 6 位密码 `.zip`（支持 PKWARE ZipCrypto & AES-256），本地内存秒解 `.xlsx`/`.csv`。
- 在顶栏查看浏览器观测到的外部资源请求次数。该数字不能测量上传流量，文件在本机处理。
- **真·离线可安装 PWA & 原生纯 JS 微信 `.xlsx` 解析器**：Cache-First Service Worker (`sw.js`)、自定义 CSV 列映射器与年度品类分布图。

</details>

---

## 为什么做 SubHunter（刺客猎手）？

打开微信支付和支付宝年度账单，你往往不知道自己到底被扣了多少「隐形续费」：

- **首月 ¥1 体验 → 次月默默扣 ¥28/月**（WPS、扫描全能王、各类工具会员）
- **半年前 ¥15/月 → 年中悄悄涨成 ¥25/月 (+67%)**（视频、网盘、流媒体会员）
- **微信自动续费 + 支付宝/Apple ID 同时扣同一家会员**（跨渠道双倍扣费半年浑然不知）
- **免密小额暗扣**（¥9.90 网盘、云存储、运营商增值包积少成多）

然而市面上的记账/订阅管理软件要么要求绑定银行账号密码、要么把你的私人消费流水上传到云端服务器，甚至自己还要收高额订阅费。

**SubHunter 刺客猎手彻底反其道而行之：**
- **100% 本地浏览器内存运算（RAM Only）**：你甚至可以**拔掉网线再拖入 CSV 账单**，没有任何一个字节会离开你的设备。
- **纯确定性时间序列金融算法（零 LLM 幻觉）**：每一笔内部互转对冲、±14 天退款冲销、涨价百分比都由纯 TypeScript 精确计算，并可点击展开直查原始账单凭证。
- **开箱即用的双语体验**：完整支持 **简体中文 / English** 一键切换与 **暖白报刊纸 / 曜石黑** 双主题。

---

## 实机界面预览

### 1. 中文 12 个月账单审计台（微信支付 + 支付宝）
<img src="docs/assets/subhunter-studio-cn.png" alt="SubHunter 中文 12 个月审计台" width="100%" />

### 2. 海外多卡账单审计台（Chase + Apple Card · English）
<img src="docs/assets/subhunter-studio-en.png" alt="SubHunter 海外账单审计台" width="100%" />

### 3. 12 个月月度暗扣热力图（曜石黑主题）& 隐私脱敏战报工坊
| 12 个月暗扣热力图（曜石黑） | 隐私脱敏战报 PNG 生成器（小红书 4:5 / X 16:9） |
| --- | --- |
| <img src="docs/assets/subhunter-heatmap-dark.png" alt="月度暗扣热力图" width="100%" /> | <img src="docs/assets/subhunter-share-card.png" alt="隐私脱敏战报卡片" width="100%" /> |

---

## 核心能力一览

1. **多平台真实账单原生解析（`src/engine/parsers.ts`、`src/engine/xlsx-parser.ts`）**
   - **微信支付账单 `.xlsx` & `.csv`**：内置零依赖纯 JS `.xlsx` 解析引擎（ZIP + DEFLATE + sharedStrings + Excel 日期序列），自动跳过顶部中文元信息表头，识别 `¥` 金额、`支出/收入/不计收支`、`已全额退款` 状态。
   - **支付宝交易明细 CSV**：兼容新版与经典版表头，内置浏览器与 Node 通用的 **`TextDecoder('gb18030')` 自动解码 GB18030 / GBK / UTF-8 BOM / UTF-16**，彻底告别乱码！
   - **海外主流银行与信用卡**：原生识别 **Chase、Amex、Apple Card、Revolut、Wise、Monzo**，并提供可视化 **自定义 CSV 列映射器** 支持全球任意银行导出文件。
   - **多币种离线换算**：支持 `CNY / USD / EUR / GBP / JPY / HKD`，可在校准抽屉中自由修改离线基准汇率。
2. **确定性内部互转与退款自动对冲（`src/engine/dedup.ts`）**
   - 自动识别并剔除 `银行卡 ↔ 零钱通 / 余额宝 / 理财通` 划转、`信用卡还款` / `花呗还款`、`已关闭订单`（同时**不会误伤用零钱通或余额宝付款的真实消费**！）。
   - 自动匹配 **±14 天内原路退款**（窗口可调），确保每一分钱消费计算精确，且在 **「内部互转与退款剔除透明台账」** 抽屉中完整公开核验。
3. **时间序列周期识别与 4 类高危刺客雷达（`src/engine/detector.ts`）**
   - 内置 55+ 中英文商户别名归并字典（自动合并 `Apple.com/bill` / `云上贵州` / `iTunes`、`WPS` / `金山办公`、`百度网盘`、`夸克`、`爱奇艺`、`腾讯视频`、`哔哩哔哩`、`Adobe`、`Netflix`、`Spotify`、`ChatGPT`、`Dropbox` 等）。
   - 精准识别 **周扣 / 月扣 / 季扣 / 年扣 / 免密小额群**，并自动标记：
     - **首月低价陷阱**：如 `¥1.00 → ¥28.00`（28 倍暴涨）
     - **悄然涨价刺客**：如 `¥15.00 → ¥25.00 (+66.7%)`，精确标出涨价生效月份
     - **跨平台重复扣费**：如同一会员在微信与支付宝同时续费，直接算出每年白扔金额
     - **免密小额暗扣群**：识别长期静默扣除的小额云存储/增值服务
4. **1 键退订行动指南 + 实时「今年已斩杀省下」计数器**
   - 每张刺客卡片内置精确到菜单层级的关闭路径（微信自动续费、支付宝免密解约、Apple ID 订阅、25+ 官方退订直达链接）。
   - 勾选 **「标记已斩杀」** 实时累加当年省下金额（本地 `localStorage` 持久化）。
5. **一键离线导出与隐私脱敏战报卡片**
   - **隐私脱敏 PNG 战报**：支持 **1080×1350（小红书 4:5）** 与 **1200×675（X/微博 16:9）**，支持金额取整模糊与隐藏真实商户名！
   - 同时支持导出 **Markdown 审计报告**、**Excel 防乱码 CSV (UTF-8 BOM)**、**结构化 JSON** 及 **`.ics` 续费提醒日历（扣费前 7 天与 1 天提醒）**。

---

## CLI 命令行用法

适合极客与年度个人财务自动审计。npm 的同名旧包已撤下，请直接通过官方 GitHub Release `.tgz` 地址免安装运行（零外部依赖）：

```bash
# 扫描整个账单文件夹（自动递归读取全部 CSV / XLSX，自动识别 GB18030/UTF-8）
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --lang zh --currency CNY
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./wechat.xlsx ./alipay.csv --lang zh --currency CNY

# 导出 Markdown / CSV / JSON / 日历提醒 .ICS
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --lang zh --format markdown --out 年度订阅审计.md
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --lang zh --format csv --out 订阅清单.csv
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --lang zh --format ics --out 续费提醒.ics

# 无需准备账单，直接体验内置 12 个月演示审计
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter demo cn --lang zh
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter demo global --currency USD --format json

# 查询指定服务的精准退订步骤
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter guides wps --lang zh
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter guides adobe --lang zh

# 严格模式：检测到高危刺客陷阱时返回退出码 2
npx -y --package https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz subhunter scan ./bills/ --strict --min-hike 15 --refund-days 14
```

---

## 本地开发与测试

```bash
git clone https://github.com/xixihhhh/subhunter.git
cd subhunter
npm install
npm run typecheck   # 严格 TypeScript 类型检查
npm test            # 运行全部 87 项 Vitest 单元与 CLI 集成测试
npm run build       # 构建离线 Web App (docs/) 与 CLI (dist/cli.js)
npm run dev         # 启动本地 Vite 开发服务器
```

---

## 开源协议

[MIT](LICENSE) © 2026 Xihaha
