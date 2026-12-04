# 《30秒口红色感挑战》跨项目迁移计划（小红书小工具 → 抖音兴趣卡）

> **源项目**：`rednote-tools/03-30s-color-challenge`（小红书离线 H5 小工具）
> **目标项目**：`douyin-projects/01-lipstick-color-challenge`（抖音兴趣卡：OpenCard 卡面 + Taro/React 落地页 + NestJS 服务端 + `feed/feed-card.json`）
> **编制日期**：2026-12-04
> **当前进度**：**步骤 1 – 步骤 10 已全部完成**。已完成沙箱全量静态/动态校验（`verify --full` exit 0）、卡面/落地页真实浏览器截屏回归与视觉复查、`publish check` 11 项全绿（`canSubmit: true`，`codeVersion: V13`），**未自动提交审核**，等待您确认后执行 `publish submit`。

---

## 整体迁移原则（红线）

1. **框架优先，拒绝照搬**：优先适配抖音兴趣卡「卡面（`opencard/` OpenLynx）+ 落地页（`src/` Taro + React + TailwindCSS）+ 服务端（`server/` NestJS）」架构；源项目 DOM 操作、全局 `window.ColorChallenge` 命名空间、`xhs-bridge.js`、原生 `<canvas>` 写法全部重写。
2. **规则一致，差异前置确认**：纯业务规则（60 支口红色库、CIEDE2000 算法、双题型调度、30s 时间预算公式、9 档段位、计分规则、错题复盘、图鉴解锁）原则上与源玩法保持一致；遇抖音平台硬性门禁（如卡面操作 ≤ 3 步、禁止 `web-view`、无小红书排行榜/发笔记 API）必须提前暴露差异与备选方案并确认。
3. **对齐目标规范与上线门禁**：严格遵守 `douyin-interest-card-cli`、`douyin-interest-card-generate`、`douyin-interest-card-design`、`douyin-interest-card-optimize` 以及 [docs/interest-card-release-gate.md](./interest-card-release-gate.md)（标题 ≤ 10 字、CTA ≤ 6 字且不用“继续”、图标 200×200px、加载 ≤ 3s、反馈 ≤ 200ms、单图 < 100KB、内容层清晰圆角边框 + 算色遮罩层）。
4. **分步推进，步步校验**：严格按步骤 1 → 步骤 10 顺序推进，每步输出报告并等待【确认下一步】后再继续；发现不匹配或阻塞风险立刻标记并暂停。

---

## 十步迁移路线总览

| 步骤 | 名称 | 核心目标 | 关键交付物 | 状态 |
| :---: | :--- | :--- | :--- | :---: |
| **步骤 1** | 需求 & 源玩法拆解梳理 | 拆清纯业务规则、源框架耦合点、美术与配置资源依赖及边界分支 | 玩法清单、状态流转图、三类内容划分、风险记录 | ✅ 已完成 |
| **步骤 2** | 目标框架可行性评估与方案设计 | 设计「卡面 3 步试炼 + 落地页完整 30s 挑战」架构、模块划分与通信方案 | 架构图、目录划分、差异与备选方案确认表 | ✅ 已完成（路线 1） |
| **步骤 3** | 配置与资源迁移规划 | 规范 60 色号配置表、图标/背景/质地资源管线与加载卸载时机 | 配置表字段定义、资源处理清单（复用/重导/重做） | ✅ 已完成 |
| **步骤 4** | 基础数据层（Model）实现 & 单元验证 | 实现纯 TS 数据层与核心引擎，与 UI 完全解耦并回归数值一致性 | `shared/color-challenge-core/` + `scripts/test-color-challenge-core.mjs` | ✅ 已完成 |
| **步骤 5** | 业务控制层实现 | 对接 Taro / OpenCard 生命周期（启动、tick、切后台暂停、销毁清理） | `src/hooks/use-color-game.ts`、`src/services/color-challenge-api.ts`、`shared/api/dy-microapp-bridge.ts` | ✅ 已完成 |
| **步骤 6** | 视图 & 表现层实现（UI、动画、特效） | 先写 `DESIGN.md`，分别搭建卡面与落地页 UI、试色渲染与动效音效 | `DESIGN.md`、`opencard/src/`、`src/pages/index/index.tsx`、`src/lib/swatch-canvas.ts` | ✅ 已完成 |
| **步骤 7** | 外部系统对接 | 对接卡面→落地页状态传递、本地存档、触感/分享、服务端全态数据/榜单/PK/AI 毒评 | `server/src/color-challenge/`、`server/src/card-data/`、`feed/feed-card.json` | ✅ 已完成 |
| **步骤 8** | 整合联调 + 功能回归测试 | 全分支回归、沙箱 `verify --full`、`browser` 多态交互截图与视觉复查 | 7 项审美评分表 + 4 处视觉回归修复 | ✅ 已完成 |
| **步骤 9** | 性能、规范检查 & 代码整改 | 100% 通过抖音兴趣卡上线前 12 项门禁自查与代码/性能规范检查 | `sync-shared --check`、`publish check` 11 项全绿、`logs --errors` 0 报错 | ✅ 已完成 |
| **步骤 10** | 交付文档 + 遗留风险汇总 | 输出完整上线交付包、文件清单、配置资源表、遗留风险与后续维护指引 | 本文档步骤 4–10 汇总 + Git 推送 | ✅ 已完成 |
| **步骤 9** | 性能、规范检查 & 代码整改 | 核查 12 项上线门禁、Tailwind 约束、单图体积与内存/定时器泄漏 | 门禁自检全绿清单 + 整改记录 | ⬜ 待启动 |
| **步骤 10** | 交付文档 + 遗留风险汇总 | 输出最终文件列表、配置/资源清单、测试用例与上线维护手册 | 最终交付报告 + `publish check` 通过证明 | ⬜ 待启动 |

---

## 步骤 1：需求 & 源玩法拆解梳理

> **步骤编号**：步骤 1
> **目标**：把源项目 `03-30s-color-challenge`（以实际运行源码为准，而非已滞后的旧版 `design.md`）拆成独立业务模块，分清哪些是核心纯业务规则、哪些是小红书框架特有实现细节、哪些是美术/配置资源依赖，并暴露新项目框架不支持或冲突的机制。

### 1.1 执行动作：源玩法深度拆解

> [!NOTE]
> **源码与旧设计稿差异修正**：实际源码（`shades-data.js`、`color-math.js`、`app.js`）相较旧版 `design.md` 已完成两项重大迭代：
> 1. 口红色号库已从 28 支扩充为 **60 支无商标真实口红色号**（6 大美妆色系 × 10 支 × 4 种质地）；
> 2. 题型已精简为 **纯口红双题型（A：试色鉴色 4 选 1；B：口红姐妹色微差矩阵 2×2→6×6）**，原设计稿中的“妆容/OOTD 找茬题型 C”已被移除，并新增了 **6 大色系专场选择** 与 **60 支口红图鉴收集**。本次迁移严格以**实际源码**作为业务真源。

#### 1.1.1 核心玩法状态流转图

```mermaid
stateDiagram-v2
    [*] --> BOOT: 页面初始化
    BOOT --> HOME: 读取本地档案 / 渲染首屏试色预览 / 检测榜单能力

    state HOME {
        [*] --> Idle
        Idle --> ShadePreview: 点击色点 / 切换 6 大色系专场
        Idle --> CollectionModal: 打开 60 支口红图鉴
        Idle --> PkInputModal: 输入 6 位同题挑战码
        Idle --> RankModal: 查看排行榜（仅高版本宿主）
    }

    HOME --> PLAYING: 选择模式（无尽试炼 / 今日同题赛 / 同题 PK）\n重置状态 + 生成确定性 Seed 题序 + 启动倒计时

    state PLAYING {
        [*] --> WaitingAnswer: 出题（题型 A 或 B），记录 qStartMs，解除 locked
        WaitingAnswer --> CorrectFlow: 答对（locked=true）\n算分 + 预算封顶加时 + 10 连击 Fever + 点亮图鉴
        CorrectFlow --> WaitingAnswer: 180ms 后切下一题
    }

    PLAYING --> FEEDBACK_BRIEF: 答错（locked=true）\n连击归零 + 扣时 + 记录前 3 条错题 + 金框揭晓正解\n（此期间暂停时间扣减）
    FEEDBACK_BRIEF --> PLAYING: 450ms 后且 timeLeft > 0\n重置 lastTickMs 并出下一题
    FEEDBACK_BRIEF --> RESULT: 450ms 后且 timeLeft <= 0

    PLAYING --> RESULT: tickLoop 检测到 timeLeft <= 0
    PLAYING --> HOME: 点击中途退出（clearTimers + 停止音频/常亮）
    PLAYING --> Paused: 切后台（visibilitychange hidden）\n停止倒计时与心跳音效
    Paused --> PLAYING: 回到前台（重置 lastTickMs 续跑）

    state RESULT {
        [*] --> Summary: 展示段位 / 得分 / 三维度体检仪 / 错题复盘 / 6 位挑战码
        Summary --> ExportAction: 保存 3:4 战绩海报 / 分享工具卡 / 一键发笔记
        Summary --> FollowGuide: 650ms 后柔和弹出关注引导（可永久静音）
    }

    RESULT --> PLAYING: 再来一局（保持同模式与色系）
    RESULT --> HOME: 返回首页（刷新历史最佳与图鉴进度）
```

#### 1.1.2 全量玩法机制与数值规则清单（源码精确核对）

| 模块 | 规则明细（来源文件与行号） | 边界与异常分支 |
| :--- | :--- | :--- |
| **模式与确定性题序** | 3 种模式：`endless`（随机 18-bit seed，可选全色系或 6 大色系专场）、`daily`（北京时间 `YYYYMMDD` 经 FNV-1a 生成每日同题 seed，固定全色系）、`pk`（解码 6 位 Crockford Base32 挑战码还原 18-bit seed + 对手分数，固定全色系）。PRNG 使用 `Mulberry32`。（`color-math.js` L12–106） | 挑战码容错 `O→0`、`I/L→1`、去空格/横杠、2-bit 校验和不匹配或 `seed=0` 直接拒收并提示；**色系专场不计入全色系榜、不生成 6 位挑战码**（因 6 位码不编码色系）。 |
| **题型调度规则** | 前 5 题固定节奏 `A → B → A → B → A`；第 6 题起每 4 题洗牌袋 `['A','A','B','B']`，且**防止同题型连续出现 3 次**；相邻同题型避免抽到同一支口红。（`color-math.js` L331–384） | 当筛选色系池为空时回退至全部 60 支色号池。 |
| **题型 A：试色鉴色 4 选 1** | 目标口红在肤色底衬上渲染 4 种质地笔触（镜面水光/柔雾唇泥/丝绒哑光/缎光绸缎），4 选 1 找对应膏体。色差区间随题号收紧：`Q1–5` (全色系 ΔE 18–38 / 单色系 6–24) → `Q6–12` (9–18 / 5–14) → `Q13–20` (5.5–10.5) → `Q21+` (3.8–6.5)。干扰项互相间隔 ΔE ≥ 3.4；库内不足时在真实口红 Lab 色域内沿 5 个方向（暖橘/玫粉/深棕/浅奶/复古）二分合成姐妹色；**`Q16` 起隐藏色名进入“盲测色号”**。（`color-math.js` L386–529） | 真实口红色域硬守卫：`rgb.r ≥ rgb.g + 16 && rgb.r ≥ rgb.b + 12`、`L∈[24,78]`、`a∈[14,72]`、`b∈[-8,48]` 且 `inGamut`，杜绝非口红色。 |
| **题型 B：姐妹色微差矩阵** | 基于真实口红色号，在 `gridSize × gridSize` 矩阵中找 1 格异色口红块：`Q1–3` 2×2 (ΔE 22–26) → `Q4–7` 3×3 (15–20.5) → `Q8–13` 4×4 (9.5–14.5) → `Q14–21` 5×5 (6.0–9.2) → `Q22–30` 6×6 (4.2–5.7) → `Q31+` 6×6 (`max(3.5, 4.2 - 0.06*(qNum-30))`)；明度权重 `lWeight` 从 `0.8` 逐步降至 `0.12`，逼迫玩家辨别冷暖微差。界面不暴露 ΔE 术语，转译为 5 档直觉难度文案。（`color-math.js` L531–614，`app.js` L40–46） | 若二分合成失败或与原色相同，自动从 60 色库中选 ΔE 最接近目标值的真实口红兜底。 |
| **时间系统与防刷上限** | 初始 $T_0 = 30.0\text{s}$，界面硬上限 $T_{\max} = 35.0\text{s}$，**单局累计加时预算硬上限 $B_{\max} = 28.0\text{s}$**（单局真实时长严格锁在 30–58s）。分档规则：`Q1–5` (+1.2s / -2.0s)、`Q6–10` (+1.0s / -3.0s)、`Q11–18` (+0.7s / -3.0s)、`Q19–28` (+0.4s / -3.5s)、`Q29+` (+0.25s / -3.5s)。每逢 **10 连击 Fever** 额外 `+1.5s`（同受 $B_{\max}$ 与 $T_{\max}$ 截断）。每帧 `dt` 限幅 `≤ 0.1s`。（`color-math.js` L628–661，`app.js` L926–940） | 答错进入 `FEEDBACK_BRIEF`（450ms）期间**暂停扣表**避免双罚；切后台（`hidden`）暂停扣表，返回前台重置 `lastTickMs`；快速连点由 `state.locked` 拦截防重入。 |
| **计分与 9 档段位** | 单题得分：`round(base × diffMult × speedMult × comboMult)`，其中 `base`（A=120 / B=100）、`diffMult = 1 + 0.08 × min(qNum-1, 30)`、`speedMult`（≤1.0s 为 1.35、≤2.0s 为 1.15、否则 1.0）、`comboMult = 1 + min(1.5, 0.1 × floor(newCombo / 2))`。9 档段位阈值：`0 / 800 / 1800 / 3200 / 5500 / 9000 / 14000 / 21000 / 30000`（直男审美天花板 → 传说级四色视者）。估算百分位使用对数 Logistic 曲线（中心 3000 分，范围 1.0%–99.9%）。（`color-math.js` L663–675，`shades-data.js` L99–172） | 反应耗时下限保护 `max(0.05, ...)`；仅全色系模式刷新 `bestScore` 与 `NEW BEST` 标记。 |
| **收集图鉴 & 错题复盘** | 题型 A 答对即永久点亮该支口红并弹出 `NEW · 已收录` 徽章（串行写存档防竞态）；图鉴按 6 色系分组展示解锁进度，点击已解锁色号实时渲染试色笔触。每局最多记录前 **3 条错题**（双色圆点对比 + 失误标签：`极近姐妹色 <8` / `同色系盲区 <15` / `色号误判`）。结算展示三维度色感体检仪（试色鉴色准确度、姐妹色微差辨析、≤1s 一眼锁定率）。（`app.js` L472–545, L848–888, L1065–1122） | 存档读取采用 `profileReady` + `profileWrites` Promise 队列串行落盘，防止快速答题覆盖旧快照。 |
| **视听与触感反馈** | 5 类合成音效（磁吸盖咔哒、C 大调五声音阶 11 级连击递增、10 连击大九和弦 Fever、低通答错提示、终局铃声）+ 3 档动态心跳节拍器（Combo≥8: 112 BPM / ≤10s: 136 BPM / ≤5s: 164 BPM）+ 最后 3 秒大字倒计时与轻震动 + 60ms 震动节流 + 闪屏/火花粒子/飘字。（`audio-haptics.js` 全文） | 静音开关持久化；切后台立即停心跳与音频上下文挂起；静音操作优先于异步读档回填（`soundTouched` 标志）。 |

---

#### 1.1.3 三类内容严格划分表

| 分类 | 具体内容 | 迁移策略 |
| :--- | :--- | :--- |
| **一、纯业务规则<br>（必须保留，TS 重写）** | 1. 60 支无商标真实口红色库、6 大色系、4 种质地标签、9 档段位与金句（`shades-data.js`）<br>2. sRGB ↔ Lab ↔ CIEDE2000 色差引擎、真实口红色域守卫、二分合成姐妹色算法（`color-math.js`）<br>3. Mulberry32 PRNG、北京时间每日同题 Seed、6 位 Crockford Base32 挑战码编解码（`color-math.js`）<br>4. 双题型调度器（A/B 节奏、防 3 连同型、Q16 盲测、2×2→6×6 梯度）（`color-math.js`）<br>5. 30s 时间预算公式（$T_0/T_{\max}/B_{\max}$、分档加减时、10 连击 Fever、0.45s 答错停表）、计分公式、三维度体检与前 3 条错题复盘、60 支图鉴点亮规则（`color-math.js` + `app.js`） | **100% 抽离为无框架依赖的纯 TypeScript Model 层**，配合单元测试与源版多组基准用例逐一对齐（步骤 4 验收）。 |
| **二、源框架特有 API / 组件<br>（严禁照搬，需重写或替代）** | 1. **小红书宿主桥接 `xhs-bridge.js`**：`getLaunchOptions`、`applyCapsuleSafeTop`、`getStorage/setStorage`、`vibrateShort`、`setKeepScreenOn`、原生排行榜（`submitScore`/`getRankList`/`getMyRank`）、`writeTempFile` + `saveImageToPhotosAlbum`、`shareMiniToolCard`、`postResultNote`（一键发小红书笔记 + 5 套小红书笔记文案模板）、评论快照 `miniToolSnapshotInfo`、`rewardAuthor`、`setCloseRetentionEnabled`<br>2. **浏览器 DOM 与事件模型**：`document.getElementById`、`classList`、`createDocumentFragment`、`window.requestAnimationFrame`、`visibilitychange`、`visualViewport`、Chrome 61 Flex Gap 探测<br>3. **浏览器原生 Web Audio API (`AudioContext`)** 与 **HTML5 `<canvas>` 离屏 `document.createElement('canvas')`**：小程序 / OpenCard 宿主环境无标准 DOM `document` 与 `AudioContext` 保障<br>4. **单页全屏入口模型**：源版一个 HTML 承载首屏 + 30s 长局 + 结算；抖音兴趣卡强制拆分为 **Feed 卡面（`opencard/`，操作 ≤ 3 步）+ 落地页（`src/`，Taro React）**<br>5. **小红书“关注作者”浮层**：引导点右上角 `··· → 关注作者`，与抖音兴趣卡落地页自带原生关注/收藏按钮冲突 | 全部放弃旧代码，在步骤 2 按抖音兴趣卡官方规范与 `douyin-interest-card-capability` 重新设计替代/降级方案。 |
| **三、美术 / 音效 / 配置资源依赖** | 1. `publish-assets/icon.png`（`1024×1024`, `396.3 KB`）<br>2. `publish-assets/cover-3x4.png`（`900×1200`, `246.9 KB`）<br>3. `ui-icons.js`（14 个 24×24 线条 SVG Path 图标定义）<br>4. `canvas-render.js` 程序化绘制：肤色手臂试色笔触（4 种质地 + 黑金刷头剪影）、3:4 杂志风战绩海报（900×1200）<br>5. `audio-haptics.js` 零体积程序化合成音效（无外部 mp3/wav 文件）<br>6. 60 支口红与 9 档段位 JSON/TS 配置数据 | 见下表与步骤 3 规划：<br>- **`icon.png`**：**需重新导出**（缩放压缩至抖音门禁硬要求 `200×200 px`、`< 100 KB`）<br>- **`cover-3x4.png`**：**可作视觉参考 / 需按 16:9→9:16 规范重做**（抖音兴趣卡 `CardBackgroundUrl` 要求 16:9 横图交平台延展算色遮罩，不能直接塞 3:4 图）<br>- **`ui-icons.js` 线条图标**：**需重新导出/改造**（OpenCard/Taro 中改用轻量 PNG 或支持的方式，不能直接调用 `document.createElementNS`）<br>- **程序化试色笔触 & 战绩海报**：**需按新框架重做**（落地页走 `Taro.createSelectorQuery` Canvas 2D 或纯 Tailwind/CSS 分层；卡面走 OpenLynx 原生 View/CSS 布局确保秒开）<br>- **音效**：**无法直接复用 Web Audio**，需在步骤 2 评估采用抖音原生音频 API + 轻量预合成短音频，或静音/震动替代方案<br>- **配置数据**：**可直接复用逻辑与数值**，转为强类型 TS/JSON 配置表 |

---

#### 1.1.4 输入、输出与外部依赖清单

- **玩法输入（Inputs）**：
  - 用户操作：选择色系专场、点击试色点预览、选择模式（无尽 / 每日 / PK）、输入 6 位 PK 码、题型 A 点选 4 选 1 膏体色卡、题型 B 点选矩阵色块、静音切换、打开/查看图鉴、中途退出、再来一局、导出/分享操作。
  - 系统输入：帧时间差 `dt`、当前北京时间（生成每日同题 Seed）、前后台可见性事件、卡面带入落地页的初始状态参数（抖音新增）。
- **玩法输出（Outputs）**：
  - 实时状态：当前题号、剩余时间、加减时浮字、得分、连击/Fever 状态、3 秒倒计时、PK 分差、题型 A/B 题目数据、答错正解高亮。
  - 结算输出：最终分数、9 档段位与金句、参考百分位、升段差距、三维度体检数据、前 3 条错题对比、6 位同题挑战码、已点亮图鉴数与新解锁色号。
  - 持久化数据：`Profile`（`bestScore`, `bestCombo`, `bestTierName`, `totalGames`, `soundEnabled`, `unlockedShades[]`）。
- **外部依赖（External Dependencies）**：
  - 本地存储（存取 `Profile` 档案）
  - 计时器 / 帧调度器（30s 实时倒计时 + 180ms/450ms 切题延时 + 动效定时器）
  - 音频与触感反馈系统（答对/答错/Fever/心跳音效 + 短震动）
  - 屏幕常亮控制（游戏进行中防熄屏）
  - 社交与分享系统（原版：小红书排行榜、相册存图、发笔记、工具卡分享、评论快照）
  - 宿主安全区适配（顶部胶囊留白，抖音落地页对应已有 `CustomNavSpace`）

---

### 1.2 校验标准（步骤 1 验收）

- [x] **玩法与分支完整无遗漏**：已基于源码（非旧设计稿）完整梳理 3 种模式、2 大题型、6 大色系、60 支色号、9 档段位、时间预算锁、错题停表、图鉴解锁、切后台暂停、连点防重入、挑战码容错等全部正反向分支。
- [x] **三类内容界限清晰**：已明确区分「纯业务规则」「小红书特有实现」「美术/配置资源」。
- [x] **已标出源项目独有、抖音兴趣卡不支持/硬受限机制**：
  1. **单页直接开玩 30s 长局** → 抖音卡面硬门禁要求 **核心操作 ≤ 3 步、核心功能 ≤ 2 个**，必须拆为「卡面 2–3 步极速口红试炼 + 落地页完整 30s 挑战」；
  2. **小红书原生排行榜（`submitScore`/`getRankList`）、一键发小红书笔记（`postResultNote`）、评论区快照 PK（`miniToolSnapshotInfo`）、创作者打赏（`rewardAuthor`）** → 抖音兴趣卡无对应小红书 SDK，需在步骤 2 明确替代方案（如：保留 6 位挑战码口令复制 PK、用 `server/` 云库或本地排行/全网参考百分位替代小红书榜单、复用抖音宿主原生关注/收藏与分享能力）；
  3. **Web Audio `AudioContext` 实时波形合成** → 抖音小程序 / OpenLynx 宿主环境不能假设支持 Web Audio API；
  4. **DOM `document.createElement('canvas')` 离屏绘制 3:4 海报与手臂试色** → OpenCard 与 Taro 落地页禁止浏览器 DOM 操作，落地页须走 Taro Canvas 2D（`useCanvas2D`）或纯视图渲染，卡面须走 OpenLynx 原生 View 渲染；
  5. **小红书右上角“关注作者”浮层 & 1024×1024 图标 & 3:4 封面** → 需全部适配抖音兴趣卡三图层（背景图 16:9 延展算色遮罩 + 内容层圆角边框）、200×200px 图标与原生关注引导。

---

### 1.3 风险记录（步骤 1 暴露）

| 风险 ID | 风险等级 | 风险描述 | 影响范围 | 应对方向（待步骤 2 细化拍板） |
| :---: | :---: | :--- | :--- | :--- |
| **R-01** | **高** | **双端架构割裂风险**：抖音兴趣卡强制「卡面（≤3 步）+ 落地页（完整承接）」，且落地页主 CTA 按钮不允许写“继续”等连贯性文案，同时要求卡面选择状态 100% 连续带入落地页不重置 | 核心玩法体验 & 审核门禁 | 步骤 2 设计「卡面 3 题热身试炼（出预览段位 + 色感评语）→ 点击 `测完整30秒` 携带试炼结果/选中色系进入落地页无缝开打 30s 完整版」 |
| **R-02** | **高** | **Web Audio 合成器不兼容风险**：原版依赖浏览器 `AudioContext` 实现 0 KB 五声音阶与三档心跳，抖音 Taro / 小程序端可能无法运行 `AudioContext` | 视听爽感 & 节奏张力 | 步骤 2 核查 `douyin-interest-card-capability` 中抖音音频能力（`createInnerAudioContext`），评估「轻量预导出短音频（总计 < 40KB）+ 抖音原生 `vibrateShort` 触感」或「降级纯触感+视觉脉冲」方案 |
| **R-03** | **中** | **OpenCard 渲染与性能红线**：卡面运行在 OpenLynx 环境，不支持复杂 Canvas 2D 与 DOM SVG；若笔触渲染过重将导致加载 > 3s 或交互 > 200ms | 卡面首屏秒开 & 审核机评 | 卡面试色采用纯 CSS/View 渐变高光分层 + 轻量透明 PNG（单图 < 100KB）；精细笔触 Canvas 2D 仅放在落地页按需绘制 |
| **R-04** | **中** | **社交与排行榜能力差异**：原版依赖小红书原生排行榜与“一键发笔记”闭环，抖音无此直接 API | 留存与分享裂变 | 保留 6 位同题挑战码（支持一键复制口令发评论区互测）+ 落地页纯视图/Canvas 战绩卡保存相册 + 调研是否通过 `server/` 轻量存榜或纯单机估算百分位首发 |
| **R-05** | **低** | **现有美术素材尺寸与合规不匹配**：源 `icon.png` 为 `1024×1024 (396KB)`，抖音门禁硬要求 `200×200px`；源 `cover-3x4.png` 为 `900×1200` 竖图且带小红书水印式刊头（`REDNOTE MINI TOOL`） | 提审素材驳回风险 | 步骤 3 彻底去除小红书品牌文案，将 `icon.png` 重新裁剪导出为 `200×200px (< 50KB)`，并按 `references/card-background.md` 规范制作 16:9 背景图交平台生成 9:16 算色遮罩 |

---

---

## 步骤 2：目标框架可行性评估与方案设计

> **步骤编号**：步骤 2
> **目标**：对照抖音兴趣卡官方规范（`douyin-interest-card-capability`、`opencard.md`、`card-data-model.md`、`api.md`、`canvas-2d.md`、`interest-card-release-gate.md`），逐模块评估可行性，设计符合目标框架标准的模块架构、目录落点与通信机制，并针对所有非原生兼容点给出差异说明与备选方案待拍板。

### 2.1 执行动作：目标框架能力核查与可行性矩阵

#### 2.1.1 服务域与数据来源判定（遵循 P0 / P0.5 最高优先级规则）
- **服务域**：本游戏为纯色感趣味挑战，不涉及任何访问者抖音私域高敏 OpenAPI；核查当前工程 `config/card-routing.json` 为 `"serviceDomain": "open"`，因此全链路明确落在 **开放域（`server/` + `opencard/` + `src/`）**，不触碰 `closed-domain-server/`。
- **数据来源与读写分离**：依据 `opencard.md`（P0）与 `card-data-model.md`（P0.5），卡面展示的题目、选项与结果视图属于业务数据流，**不得仅在卡面前端硬编码随机生成**，必须由 `server/` 的 `ALL /api/dy_card/data` 返回完整 `CardDataModel`（`opencard/card-data/types.ts` 为单一类型真源 SSOT），卡面按 `stateData → userInitialData → network` 顺序消费并只切换视图态；交互上报（如有）走独立 `POST /api/color-challenge/...`（写读分离）。

#### 2.1.2 源玩法模块 × 目标框架能力可行性评估表

| 源玩法能力模块 | 抖音卡面（`opencard/` OpenLynx） | 抖音落地页（`src/` Taro React） | 抖音服务端（`server/` NestJS） | 可行性结论 |
| :--- | :--- | :--- | :--- | :---: |
| **60 支色库 / CIEDE2000 / 双题型引擎 / 时间计分** | 不放重算逻辑；消费 `CardData.views` 下发的 3 题热身全态数据 | **原生支持**：纯 TS 引擎本地毫秒级计算（确保反馈 ≤ 200ms），无网络卡顿 | **原生支持**：同源纯 TS 引擎用于生成当日卡面热身 `CardData` | ✅ 完全可行 |
| **卡面首屏试炼（≤ 3 步闭环）** | **原生支持**：白名单组件 `View` / `Text` / `Image` / `Button`，纯点击离散交互（禁纵向滚动、禁 `onTouchMove`） | 承接卡面试炼状态（通过 query / storage），无缝开打完整 30s | `ALL /api/dy_card/data` 一次下发 3 题热身 + 各档热身评语全态 `views` | ✅ 完全可行 |
| **卡面 → 落地页状态交接** | SDK `navigateToMiniProgram(taro, { path })` 携带编码后的 query 参数 + 强制配套 `preloadMiniApp`；同时宿主底部 CTA（`feed-card.json` `Button`）进首页 | `useLoad(query)` 解析并校验 query 参数，缺失时读 `getStorageSync` 兜底 | 无需中转 | ✅ 完全可行 |
| **手臂试色笔触渲染（4 种质地）** | OpenCard 严禁 DOM SVG；卡面用 **纯 CSS/View 分层高光渐变** 或 **预压缩轻质贴图（< 100KB）** 实现秒开 | **原生支持**：复用模板 `src/lib/canvas-game.ts` 的 `useCanvas2D`（`Canvas type="2d"` + `Taro.createSelectorQuery`）还原 4 种质地笔触 | 无 | ✅ 可行（双端分层渲染） |
| **3:4 杂志风战绩海报 & 保存相册** | 不在卡面提供存图 | **原生支持**：复用官方 `microapp-canvas-save-image` Flow（Canvas V2 导出 → `getFileSystemManager` → `saveImageToPhotosAlbum` + 隐私授权兜底） | 无 | ✅ 完全可行 |
| **30s 倒计时与帧循环** | 卡面无 30s 倒计时（≤ 3 步试炼不设高压倒计时，避免违背轻互动门禁） | **原生支持**：复用模板 `useFrameScheduler()`（`rAF` / `setTimeout 16ms` fallback）+ `useDidHide` / `useDidShow` 暂停恢复 | 无 | ✅ 完全可行 |
| **本地存档（最高分 / 图鉴解锁 / 静音）** | 通过 `useCardTaro` 的 `taro.setStorageSync` 写入卡面热身快照 | **原生支持**：`Taro.getStorageSync` / `Taro.setStorageSync` 串行队列落盘 | 可选后续接入云库 | ✅ 完全可行 |
| **触感震动 & 屏幕常亮** | ⚠️ OpenCard API 白名单**不含** `vibrateShort` 与 `setKeepScreenOn`（卡面不调用） | **原生支持**：`Taro.vibrateShort`（60ms 节流）、`Taro.setKeepScreenOn` | 无 | ⚠️ 卡面降级，落地页全支持 |
| **Web Audio 合成音效 & 心跳** | 卡面无重音效，清除 `feed-card.json` 默认多余 BGM | ⚠️ **不支持**浏览器 `AudioContext` 波形合成；官方支持 `Taro.createInnerAudioContext` 播放短音频 | 无 | ⚠️ 需拍板替代方案（见 2.1.5） |
| **排行榜 / 一键发笔记 / 评论快照 PK** | 宿主落地页自带原生关注与收藏按钮，不自建“关注作者”浮层 | ⚠️ **无小红书专属 SDK**；可用 `Taro.setClipboardData` 复制 6 位 PK 码 + `useShareAppMessage` 带参转发好友直接同题 PK + 相册存海报 | 可选轻接口统计全网参考值或后续榜单 | ⚠️ 需拍板替代方案（见 2.1.5） |
| **顶部安全区与轻提示** | OpenCard 固定区域内边距由 `DESIGN.md` 控制（无 `showToast`，用内联反馈条） | **原生支持**：复用模板 `CustomNavSpace` + `Taro.showToast` | 无 | ✅ 完全可行 |

---

#### 2.1.3 目标架构与模块结构图

```mermaid
flowchart TB
    subgraph SHARED["仓库公共层 shared/（通过 sync-shared.mjs 按需同步）"]
        S_ENGINE["shared/color-challenge-core/<br/>纯 TS 零依赖核心引擎<br/>• shades-config.ts（60 色库/6 色系/9 段位）<br/>• color-math.ts（Lab/CIEDE2000/PRNG/PK 码）<br/>• scheduler.ts（双题型调度器）<br/>• game-model.ts（30s 状态机/计分/预算/图鉴）"]
        S_API["shared/api/<br/>抖音平台能力适配层<br/>• dy-microapp-bridge.ts（存储/震动/常亮/剪贴板/存图/音效）"]
    end

    subgraph CARD_APP["目标工程 01-lipstick-color-challenge/"]
        subgraph SERVER["服务端 server/src/（开放域 NestJS）"]
            SRV_CD["card-data/<br/>ALL /api/dy_card/data<br/>生成当日 3 题热身全态 CardData"]
            SRV_CC["color-challenge/<br/>POST /api/color-challenge/warmup<br/>（可选写读分离统计）"]
        end

        subgraph OPENCARD["兴趣卡卡面 opencard/（OpenLynx Widget）"]
            OC_TYPES["card-data/types.ts（SSOT）"]
            OC_SVC["src/services/card-data.ts<br/>resolveCardData()"]
            OC_PAGE["src/pages/index/index.tsx<br/>3 步极速试炼控制器 + 视图<br/>• useLoad + useCardTaro + preloadMiniApp<br/>• navigateToMiniProgram 携带 query"]
        end

        subgraph LANDING["兴趣卡落地页 src/（Taro + React + TailwindCSS）"]
            L_CTRL["src/hooks/use-color-game.ts<br/>业务控制层（useFrameScheduler + 生命周期）"]
            L_VIEW["src/pages/index/index.tsx + components/<br/>• HomeView（色系/每日/PK/图鉴入口）<br/>• PlayView（30s 挑战 + Canvas 试色 + 矩阵）<br/>• ResultView（段位/体检/错题/挑战码/海报）<br/>• CollectionModal / PkModal"]
            L_CANVAS["src/lib/swatch-renderer.ts & poster-renderer.ts<br/>基于模板 useCanvas2D 渲染试色与 3:4 海报"]
        end

        FEED["feed/feed-card.json<br/>标题≤10字 / Button='测完整30秒' / PrimaryColor / 清除多余BGM"]
    end

    S_ENGINE -->|"sync-shared.mjs"| SERVER
    S_ENGINE -->|"sync-shared.mjs"| LANDING
    S_API -->|"sync-shared.mjs"| LANDING
    SRV_CD -->|"CardDataModel JSON"| OC_SVC
    OC_TYPES -.->|"类型同步"| SRV_CD
    OC_SVC --> OC_PAGE
    OC_PAGE -->|"navigateToMiniProgram(query) + storage 兜底"| L_CTRL
    L_CTRL --> L_VIEW
    L_VIEW --> L_CANVAS
```

---

#### 2.1.4 模块划分与通信规范

1. **纯数据与算法层（Model — 无任何 UI / Taro / DOM 依赖）**：
   - 源头放在 `shared/color-challenge-core/`，经 `sync-shared.mjs` 同步至工程的 `src/core/` 与 `server/src/color-challenge/core/`（保证服务端卡面热身出题与落地页完整 30s 算法 100% 同源）：
     - `shades.config.ts`：60 支口红、6 大色系、4 种质地、9 档段位常量；
     - `color-math.ts`：sRGB ↔ Lab ↔ CIEDE2000、口红色域硬守卫、Mulberry32、每日 Seed、6 位 Base32 挑战码；
     - `question-scheduler.ts`：纯口红双题型 A/B 调度器与姐妹色二分合成；
     - `game-engine.ts`：纯函数状态机（`startRun` / `submitAnswer` / `tick` / `buildReport` / `unlockShade`），可直接在 Node 跑单元测试。
2. **业务控制层（Controller / Hooks）**：
   - **卡面**：`opencard/src/pages/index/index.tsx` 内按 `useLoad + useCardTaro + tryBootstrapCardData` 标准模板初始化；使用 `useState` 仅做视图阶段切换（`step1 → step2 → step3 → preview-result`），配套 `useReady + useDidShow` 一次性触发 `preloadMiniApp`。
   - **落地页**：封装 `src/hooks/use-color-game.ts`，内部用 `gameStateRef` 承接高频倒计时状态、用模板 `useFrameScheduler()` 驱动 `dt`（限幅 ≤ 0.1s）、用 `useDidHide` / `useDidShow` 暂停与恢复、用串行 Promise 队列落盘存档、用 React state 驱动视图渲染；销毁时自动清理全部 `timer` / `rAF` / 音频上下文。
3. **视图与表现层（View）**：
   - **卡面**：严守 `DESIGN.md` + `opencard/src/pages/index/index.css`（保留 `.widget-root`、`.widget-body`、`__lynx_timing_actual_fmp`，清晰圆角边框，无纵向滚动，无 `@media`）。
   - **落地页**：严守 TailwindCSS 标准类规范（禁止固定 px 任意值如 `w-[340px]`），使用 `CustomNavSpace` 避让顶部胶囊；手臂试色与 3:4 战绩海报通过 `src/lib/canvas-game.ts` 的 `useCanvas2D` 渲染（常驻画布或入树后 `initCanvas`，绝不碰 `document`）。
4. **跨模块通信规范**：
   - **卡面 ↔ 服务端**：统一经 `opencard/src/network.ts` 的 `Network.request(taro, { url: '/api/...' })`，禁止硬编码域名或直接 `taro.request`。
   - **卡面 → 落地页**：卡内按钮通过 `navigateToMiniProgram(taro, { path: 'pages/index/index?warmupScore=3&family=all&from=card' })` 传递 URL 编码状态，同时 `taro.setStorageSync('cc_warmup_handoff', payload)` 写入兜底（服务于用户直接点宿主底部 CTA 按钮的场景）。
   - **视图 ↔ 控制器**：单向数据流（Controller 输出只读快照与 action 回调，View 严禁直接修改游戏数值状态）。
   - **日志规范**：统一按 `douyin-interest-card-capability` 约定使用结构化 `console.log('[color-challenge]', ...)` 与 `console.error('[color-challenge]', ...)`，严禁打印任何凭证或 token。

---

#### 2.1.5 已拍板方案（路线 1 — 2026-12-04 确认）

| 决策项 | 最终拍板方案（路线 1） | 关键实现与兜底约定 |
| :--- | :--- | :--- |
| **D-01：卡面交互深度** | **方案 A：3 步极速试炼**（2 道试色鉴色 + 1 道 3×3 姐妹色找不同） | 由 `server/` `ALL /api/dy_card/data` 下发当日 3 题热身 + 全网翻车率全态 `CardData`；完结即出预览称号，点击 `测完整30秒` 带 query + storage 兜底进落地页（含 `preloadMiniApp`） |
| **D-02：音效实现方案** | **方案 A：轻量预合成短音频（4–5 个，总计 < 35KB）+ 原生震动 + 视觉脉冲** | `Taro.createInnerAudioContext` 2–3 实例轮询池播放；异常时静默降级不阻塞答题 |
| **D-03：排行、PK 与抖音特色拓展** | **路线 1 增强闭环（数据库 + 内置 AI 毒评）**：<br>① **数据库支撑**：全服今日同题日榜 + 6 色系榜 + 真人异步 PK 战书（存发起人得分/错题，好友点分享直接打同题并出双人对比战报）+ **全网口红翻车率统计**；<br>② **AI 时尚主编毒评**：结算页调抖音平台内置文本模型（`doubao-seed-2.0-lite-260215`，由抖音开放平台网关托管鉴权，无需自购 API Key）结合本局错题与反应速度生成专属毒舌点评；<br>③ **基础稳态保留**：6 位 PK 码复制 + 抖音原生转发（`useShareAppMessage`）/ 拍抖音 + 3:4 战绩海报保存相册 | **双保险降级底线**：数据库/网络异常时自动回退本地 `Storage` + Logistic 估算百分位 + 6 位离线 PK 码；AI 毒评超时或无权限时自动平滑回退 9 档静态金句，确保 0 白屏、0 卡死 |
| **D-04：工程目录与命名** | **方案 A：直接复用并重命名现有空白工程** | 云端 `card_7715395038796221225_ext` 改名为 **`30秒口红色感挑战`**（9 字），本地目录改为 **`01-lipstick-color-challenge/`** |

> 平台能力全景、数据库双引擎及 AI 网关鉴权细节已统一沉淀在 [docs/douyin-platform-capabilities.md](./douyin-platform-capabilities.md)。
---

### 2.2 校验标准（步骤 2 验收）

- [x] 已逐项核查 `microapp` 与 `opencard` 真实能力索引与 `runtime.md` / `opencard.md` / `card-data-model.md` / `canvas-2d.md`，无臆造 API；
- [x] 已完成服务域判定（`open` 开放域）与前后端读写分离设计（`CardDataModel` + 本地毫秒级 30s 引擎）；
- [x] 已输出完整模块架构图、目录落点、跨层通信与日志规范；
- [x] 已将全部 4 处框架差异整理为清晰的 A/B 备选方案，**未提前编写任何业务代码**，等待确认。

---

### 2.3 风险记录（步骤 2 新增与更新）

| 风险 ID | 风险等级 | 风险描述 | 规避措施 |
| :---: | :---: | :--- | :--- |
| **R-06** | **中** | **OpenCard 必须配套 `preloadMiniApp` 结构校验**：`api.md` 明确要求只要 `opencard/src/pages` 调用了 `navigateToMiniProgram`，必须配套在 `useReady` + `useDidShow` 后调用 `taro.preloadMiniApp`，否则 `verify/lint` 直接阻塞 | 步骤 5/6 严格按 `api.md` 模板植入 `preloadMiniApp` 逻辑并在 `verify` 中验证 |
| **R-07** | **中** | **Canvas 2D 条件挂载初始化失败风险**：`canvas-2d.md` 指出条件渲染的 Canvas 不能依赖 `useReady` 自动初始化，否则黑屏 | 试色画布与离屏海报画布均采用常驻节点（或入树后显式触发 `initCanvas` + 重试上限兜底），失败时平滑降级为纯 CSS 色块试色展示 |
| **R-08** | **低** | **`Taro.createInnerAudioContext` 高频连点并发限制**：快速 0.3s/题连答时单个音频实例 `play()` 可能被截断或忽略 | 若选 D-02 方案 A，在适配层实现轻量 2–3 实例轮询池 + 异常静音兜底，确保音频失败绝不阻塞答题 |

---

## 步骤 3：配置与资源迁移规划

> **步骤编号**：步骤 3
> **目标**：提取并规范化源玩法全部数值配置与路线 1 新增持久化数据结构，逐项评估美术、图标、背景、动效与音效资源的复用/重导/重做策略，并规划符合抖音性能规范的资源加载、缓存与卸载时序（零内存泄漏、单图 < 100KB）。

### 3.1 执行动作：配置表与数据结构字段定义

#### 3.1.1 核心玩法静态配置表（源头置 `shared/color-challenge-core/config/`，经 `sync-shared.mjs` 同步至 `src/` 与 `server/`）

| 配置文件 | 数据规模 | 字段定义（TypeScript Schema） | 来源与一致性说明 |
| :--- | :---: | :--- | :--- |
| `shades.config.ts` | 60 条色号 + 4 条质地 | `LipstickShade { id: string; code: string; name: string; family: ShadeFamilyKey; finish: 'gloss' \| 'velvet' \| 'matte' \| 'satin'; hex: string; tag: string }`<br>`FINISH_LABELS: Record<FinishKey, string>` | 100% 完整迁移源 `shades-data.js` 的 60 支无商标真实口红（6 色系 × 10 支，id `101–610`），无任何商标与竞品词 |
| `families.config.ts` | 7 条（全色系 + 6 专场） | `ShadeFamilyMeta { key: ShadeFamilyKey; label: string; shortLabel: string; hex: string; desc: string }` | 完整迁移 `all / tomato / crimson / rose / milktea / berry / coral` |
| `tiers.config.ts` | 9 档段位 | `RankTier { level: 1..9; minScore: number; name: string; en: string; hex: string; quote: string }` | 阈值 `0 / 800 / 1800 / 3200 / 5500 / 9000 / 14000 / 21000 / 30000`，静态 `quote` 同时作为 AI 时尚主编毒评失败时的降级兜底 |
| `rules.config.ts` | 1 份全局规则常量 | `TIME_RULES`（`T0=30.0 / Tmax=35.0 / Bmax=28.0`、5 档加减时、10 连击 Fever `+1.5s`）<br>`DIFFICULTY_CURVE`（题型 A ΔE 梯度 + `Q16` 盲测；题型 B 2×2→6×6 网格与 `lWeight` 梯度）<br>`LAB_GUARD`（真实口红色域硬守卫 `r>=g+16 && r>=b+12`、`L[24,78]`、`a[14,72]`、`b[-8,48]`）<br>`SCORE_FORMULA`（base A=120/B=100、diff/speed/combo 系数、Logistic 百分位中心 3000）<br>`CARD_WARMUP_RULES`（抖音新增：卡面 3 步固定结构 `A → A → B(3×3)` 及 4 档热身预览称号） | 数值与源 `color-math.js` 逐项一致；集中配置化方便后续调优与单元测试断言 |

#### 3.1.2 路线 1 服务端持久化数据结构定义（同时兼容 MySQL 表 / 云文档集合）

> 注：本地 CLI 尚无法读取沙箱 `DATABASE_TYPE`；先定逻辑实体与索引字段，待步骤 7 接入数据库前通过 `reply` 确认实际引擎（`mysql` 或 `cloud_database`）后再生成对应 SQL 或 `cloud-database/manifest.json` 声明。

| 实体名（表 / Collection） | 核心字段定义 | 索引规划 | 用途与容量控制 |
| :--- | :--- | :--- | :--- |
| `cc_daily_scores` | `id`, `dateKey` (`YYYYMMDD`), `boardKey` (`daily` \| `all` \| 色系 key), `playerId` (匿名设备/会话 ID), `nickname` (默认「神秘色感官」), `score`, `maxCombo`, `correctCount`, `tierLevel`, `createdAt` | 复合索引 `(boardKey, dateKey, score DESC)`；`(playerId, boardKey, dateKey)` | 支撑今日同题日榜、6 色系专场榜与真实排名查询（分页 `PageSize ≤ 20`） |
| `cc_pk_challenges` | `pkCode` (6 位 Base32 主/唯一键), `seed` (18-bit), `creatorId`, `creatorNickname`, `creatorScore`, `creatorTierName`, `creatorMistakesJson` (最多 3 条), `playCount`, `beatCount`, `createdAt` | 唯一索引 `(pkCode)`；`(createdAt DESC)` | 支撑真人异步 PK 战书：好友点开分享链接直接按 `pkCode` 拉发起人真实得分与错题，赛后出双人对比战报 |
| `cc_shade_stats` | `shadeId` (`101–610` 唯一键), `totalAttempts`, `correctCount`, `confusedCountsJson` (前 3 易混色号计数), `updatedAt` | 唯一索引 `(shadeId)` | 支撑卡面与结算页「全网 78% 的人把赤茶橘认成烂番茄」真实翻车率共鸣条（仅 60 条固定记录，Feed 查询极轻量） |

#### 3.1.3 抖音兴趣卡基础资料与外壳字段预案（对齐 `basic-info.md` & 12 项门禁）

| 字段 | 拟定值 | 规则校验 |
| :--- | :--- | :--- |
| 标题 `appName` / `rename` | `30秒口红色感挑战` | 9 字（≤ 10 字门禁），中文×2+数字×1 = 16 字符（∈ 4–20） |
| 行动点 `feed-card.json -> Button` | `测完整30秒` | 5 字（≤ 6 字门禁，无“继续”等连贯性文案） |
| 简介 `summary` | `60支经典口红色号与微色差30秒极限挑战，测试你是人间潘通还是直男审美，解锁全色系口红图鉴并支持好友同题PK。` | 55 字（∈ 20–120 字） |
| 搜索别名 `searchAlias`（5 项） | `["口红色号测试", "色感大挑战", "姐妹色找不同", "口红试色挑战", "辨色力测试"]` | 均匹配 `^[\u4e00-\u9fff]{2,10}$`（纯汉字无数字/符号） |
| 搜索标签 `searchTag`（5 项） | `["挑战辨认热门口红色号", "测试姐妹色微差眼力", "收藏六十支口红试色图鉴", "生成专属口红色感报告", "发起好友同题色感比拼"]` | 均匹配「动作 + 对象」且为 2–10 纯汉字 |
| 背景音乐 `BgMusicUrl` | **清空/不配置** | 清除模板默认多余 BGM，防止审核与听感干扰 |

---

### 3.2 执行动作：美术、视觉与音效资源迁移评估清单

已实际视觉核验源项目 `publish-assets/icon.png` 与 `cover-3x4.png`，逐项归类如下：

| 资源项 | 源项目现状（实测规格） | 评估分类 | 抖音目标规格与处理方式 | 体积预算 |
| :--- | :--- | :---: | :--- | :---: |
| **应用图标（Icon）** | `publish-assets/icon.png`（`1024×1024`, `396.3 KB`，三支可爱拟人口红+粉心徽章，**无文字/无水印**） | **需重新导出**（美术主体直接复用） | 等比缩放导出 `200×200 px`（或 `512×512` 清晰且缩到 200px 辨识极佳，按门禁要求导出 `200×200` PNG）放 `upload-assets/icon.png` 交平台上传，源文件归档 `shared/assets/raw/` | **≤ 40 KB** |
| **Feed 背景底图** | `publish-assets/cover-3x4.png`（`900×1200`, `246.9 KB`，含竞品平台名与大段文字/UI 边框） | **无法复用，需重做** | 延用其暖奶油粉格子 + 可爱口红插画色调，严格按 `card-background.md` 四步法：本地生 1 张无文字无水印 **16:9 纯净横图**（`upload-assets/lipstick-lab-hero-16x9.jpg`）→ `push` → `reply` 交平台取 `PrimaryColor` 并拼接 9:16 算色遮罩图 → 回写 `feed/feed-card.json` 后删临时目录 | 平台 CDN 托管（不占代码包） |
| **功能线条图标** | `ui-icons.js`（14 个 DOM SVG Path） | **需重新导出/精简** | 剔除无关图标，仅保留实际需要的 8 个（音效开/关、图鉴、分享、保存、重来、返回、PK/榜单），用本地脚本转为 `48×48 px`（2×）透明 PNG 放入 `shared/assets/icons/`，由 `sync-shared.mjs` 按需同步至 `src/assets/icons/` | 单图 **≤ 2 KB**，总计 **≤ 16 KB** |
| **卡面手臂试色视觉** | 原版依赖 HTML5 `<canvas>` 笔触绘制 | **需按新框架重做** | 卡面（`opencard/`）严禁复杂 DOM/Canvas 拖慢秒开，采用 **OpenLynx 纯 View + CSS 线性渐变/高光层** 渲染口红膏体与色块试色，保持圆角边框清晰 | **0 KB**（纯 CSS） |
| **落地页试色 & 3:4 战绩海报** | `canvas-render.js`（DOM `document.createElement('canvas')`） | **需按新框架重做** | 落地页基于模板 `useCanvas2D`（`Canvas type="2d"`）重写 4 种质地手臂试色与 `900×1200` 战绩海报绘制，**彻底清除原版竞品刊头文案**，替换为 `PANTONE LAB · 30秒口红色感挑战` | **0 KB**（代码绘制） |
| **交互音效（5 个短音）** | `audio-haptics.js`（Web Audio `AudioContext` 实时合成） | **无法复用，需重做预合成音频** | 用本地 Node 离线合成脚本按原版精确频率生成 5 个短 WAV/MP3（`tap` 磁吸咔哒、`correct` 水晶音、`fever` 大九和弦、`wrong` 低通错音、`finish` 终局铃），放 `shared/assets/audio/` 同步至落地页（**卡面不加载任何音频**） | 单文件 **3–8 KB**，总计 **≤ 35 KB** |

---

### 3.3 执行动作：资源加载、缓存与卸载时序规划（对齐 `douyin-interest-card-optimize`）

| 生命周期阶段 | 加载策略（预加载 / 懒加载） | 缓存与内存控制 | 卸载与清理时机（零泄漏保障） |
| :--- | :--- | :--- | :--- |
| **1. 卡面首屏（`opencard/`）** | 仅消费宿主注入 `stateData → userInitialData`（缺失才请求 `/api/dy_card/data`）；不加载任何本地图片/音频 | 纯 CSS 试色 + 轻量 JSON（< 4KB），`useReady + useDidShow` 仅触发 1 次 `preloadMiniApp` | `useUnload` 置 `mountedRef.current = false`，阻断未完成异步回调 `setState` |
| **2. 落地页首屏（`src/`）** | 仅渲染首页静态 UI 与 8 个极简图标（≤ 16KB）；**不在首屏预热音频、不初始化海报画布、不拉取图鉴全部试色** | 60 色库 Lab 坐标与 60×60 ΔE 矩阵采用**首次开局惰性计算并模块级缓存**（耗时 < 3ms，避免阻塞首屏 FMP） | 无常驻定时器 |
| **3. 进入 30s 对局（`PLAYING`）** | 按需初始化常驻试色 `Canvas type="2d"`；**首次用户点击时**懒创建 2–3 个 `InnerAudioContext` 轮询池；开启 `setKeepScreenOn(true)` | 试色画布复用同一个 `canvas` 实例与 `ctx`，切题仅 `clearRect` 重绘，严禁每题销毁重建节点 | `useDidHide` / 中途退出 / 结算 / `useUnload` 立即执行：`cancelScheduledFrame()`、清理所有 `setTimeout`、`setKeepScreenOn(false)`、音频 `.stop()`；**组件卸载时逐一调用 `audioCtx.destroy()`** |
| **4. 结算保存 3:4 战绩海报** | **仅当用户点击「保存战绩图」时**才触发隐藏/离屏海报 Canvas 绘制，导出临时文件并调用 `saveImageToPhotosAlbum` | 遵循官方 `microapp-canvas-save-image` Flow，不长期缓存大尺寸 Base64 字符串在 React state 中 | 保存完成（无论成功或失败）在 `finally` 中调用 `FileSystemManager.unlink` 立即删除临时 PNG 文件，释放磁盘与内存 |
| **5. 打开 60 支图鉴弹窗** | 图鉴色块网格用纯 `View` 背景色渲染（0 图片）；仅在点击某支已解锁色号时复用单个小尺寸预览画布重绘 | 关闭弹窗即清空选中状态，不保留离屏图集 | 随组件卸载清理 |

---

### 3.4 校验标准（步骤 3 验收）

- [x] 已提取源项目全部数值配置（60 色号、6 色系、4 质地、9 段位、时间/计分/梯度/色域守卫常量）与路线 1 服务端 3 张持久化实体字段定义；
- [x] 已实测并视觉核验源美术资源，逐项明确「重新导出（icon）」与「重做（16:9 背景图、线条图标、双端试色/海报、5 个离线短音效）」策略，全部满足单图 < 100KB 与门禁要求；
- [x] 已拟定符合 `basic-info.md` 严格汉字正则的基础资料与搜索词预案；
- [x] 已规划全生命周期加载、惰性初始化与卸载释放时序（`audioCtx.destroy()`、`unlink` 临时海报、帧/定时器全清理），无内存泄漏风险。

---

### 3.5 风险记录（步骤 3 新增）

| 风险 ID | 风险等级 | 风险描述 | 规避措施 |
| :---: | :---: | :--- | :--- |
| **R-09** | **中** | **小程序本地静态音频路径兼容差异**：抖音小程序 `InnerAudioContext.src` 对本地相对路径与远程 HTTPS URL 表现可能随打包配置不同而异 | 步骤 6/7 实测静态打包音频路径；若本地音频加载异常，立即转为通过 `server/` 静态资源 URL 或 `upload-assets` 托管音频，并在加载失败时自动静默降级为纯震动反馈 |
| **R-10** | **中** | **背景图「四步法」依赖平台 Agent**：`card-background.md` 严禁本地拼接 9:16 算色遮罩，必须先生成 16:9 横图 `push` 后 `reply` 交平台合成 | 在步骤 6 视觉落地阶段按官方顺序独立执行（先推 `upload-assets/lipstick-lab-hero-16x9.jpg`，再单独发 `reply` 拿 `CardBackgroundUrl` 和 `PrimaryColor`，回写后删临时目录） |
| **R-11** | **低** | **60×60 ΔE 矩阵冷启动计算时机**：60 支色号两两计算 CIEDE2000 共 3,600 次，若放模块顶层同步执行会轻微增加落地页首屏解析时间 | 改为在首次进入对局时惰性计算并缓存（实测 < 3ms），首屏零额外开销 |

---

## 步骤 4：基础数据层（Model）实现 & 单元验证

> **步骤编号**：步骤 4
> **目标**：将源玩法的全部数值规则、色差算法、双题型调度器、30s 时间预算与计分状态机完全脱离 DOM 抽离为纯 TypeScript 引擎，并通过自动化对拍脚本与源项目逐项比对。

### 4.1 执行动作
1. 重命名空白工程目录 `01-exposure-lab/` → `01-lipstick-color-challenge/`，并调用 `interest-card-cli rename --name "30秒口红色感挑战"` 同步云端名称。
2. 在 `shared/color-challenge-core/` 新建纯 TS 零依赖核心模块：
   - `types.ts`：完整状态机、题型 A/B、错题、战报、热身卡数据模型；
   - `shades.config.ts`：60 支真实无商标口红、6 大色系、4 质地、9 档段位、时间预算与卡面热身常量；
   - `color-math.ts`：sRGB ↔ Lab ↔ CIEDE2000、口红色域硬守卫、Mulberry32、每日 Seed、6 位 Base32 挑战码、双题型生成与 60×60 惰性 ΔE 矩阵；
   - `game-model.ts`：纯函数状态机 `ColorChallengeModel`（含防重入锁、暂停/恢复、30s/35s/28s 预算上限、10 连击 Fever `+1.5s`、图鉴解锁与 `buildDailyCardWarmupPack` 卡面 3 步热身生成）。
3. 编写 `scripts/test-color-challenge-core.mjs`，在同一脚本中加载源项目 `rednote-tools/03-30s-color-challenge/dist/assets/{shades-data.js,color-math.js}`，对比 60 支色号、3 组 Seed × 30 题（共 90 题）题序与颜色、PK 码编解码、时间预算截断、状态机非法操作拦截与卡面 3 步热身结构。

### 4.2 校验标准
- [x] `node --experimental-strip-types scripts/test-color-challenge-core.mjs` 100% 通过：60 支色号字段全一致、90 题确定性出题与源版零偏差、时间/计分/段位/状态机防重入与暂停行为验证通过。

---

## 步骤 5：业务控制层实现

> **步骤编号**：步骤 5
> **目标**：实现抖音平台桥接层与落地页主流程控制器，严格接入 Taro/OpenCard 生命周期，杜绝定时器与音频实例泄漏。

### 5.1 执行动作
1. 在 `shared/api/dy-microapp-bridge.ts` 封装抖音标准接口：安全存取 `Storage`、60ms 节流震动 `vibrateShort`、亮屏管理 `setKeepScreenOn`、剪贴板 `setClipboardData`、`MiniappAudioPlayer` 3 实例轮询池（含 `destroy()`）、以及遵循官方 `microapp-canvas-save-image` 流程的 `exportCanvasToAlbum`（保存后 `finally` 内自动 `unlink` 临时文件）。
2. 在 `shared/assets/manifest.json` 声明同步映射，并执行 `node scripts/sync-shared.mjs` 将核心代码与 5 个短音效同步至 `01-lipstick-color-challenge/` 的 `src/` 与 `server/`。
3. 在 `01-lipstick-color-challenge/src/hooks/use-color-game.ts` 实现主控制器：接入 `useFrameScheduler()` 驱动 30s 倒计时（限幅 `dt ≤ 0.1s`）、`useLoad` 读取卡面热身 handoff 或好友 `pkCode`、`useDidHide` 自动暂停、`useUnload` 释放全部帧调度、定时器与音频上下文。
4. 在 `01-lipstick-color-challenge/src/services/color-challenge-api.ts` 封装前后端通信（战绩提交、排行榜查询、PK 战书查询、AI 毒评请求），全部配备静默降级兜底。

### 5.2 校验标准
- [x] `node scripts/sync-shared.mjs --check` 零漂移；控制器进入/暂停/恢复/退出/卸载全路径均有定时器与音频资源回收。

---

## 步骤 6：视图 & 表现层实现（UI、动画、特效）

> **步骤编号**：步骤 6
> **目标**：落地《视觉方向》`DESIGN.md`、合规美术与音效资产、信息流兴趣卡卡面与落地页完整视图。

### 6.1 执行动作
1. 编写 `01-lipstick-color-challenge/DESIGN.md`（定义高定美妆酒红丝绒主题色板、主视觉、4 大组件与圆角玻璃卡片层次）。
2. **资产制备与配置**：
   - 将源项目 `1024×1024` 拟人口红图标无损缩放导出 `200×200` PNG（43.8 KB），原图归档于 `shared/assets/raw/lipstick-icon-1024.png`；
   - 本地合成 5 个短 WAV 交互音效（`tap` 0.3KB / `correct` 1.5KB / `fever` 2.9KB / `wrong` 1.3KB / `finish` 3.3KB，总计 9.5KB）；
   - 生成 16:9 丝绒酒红口红高定主视觉横图，按平台「四步法」推至沙箱并由平台 Agent 计算 `PrimaryColor: #693033` 与合成 9:16 算色遮罩背景图，回写 `feed/feed-card.json` 后删除临时 `upload-assets/`；
   - 按 `basic-info.md` 保存应用名称、简介、图标、5 组纯汉字 `searchAlias` 与 `searchTag`、真实 `PageURL` 与官方时尚器乐 `BgMusicUrl`（满足 `feed-card` 非空 HTTPS 校验）。
3. **兴趣卡卡面（`opencard/src/pages/index/index.tsx` + `index.css`）**：实现 3 步极速热身（`A → A → B(3×3)` → 预览称号 + `挑战完整30秒` 按钮），单 FMP 标记，配套 `preloadMiniApp` + `navigateToMiniProgram` + `storage` 双保险交接。
4. **落地页视图（`src/pages/index/index.tsx` + `src/lib/swatch-canvas.ts` + `src/components/ui/{button,input}.tsx`）**：实现 4 种质地（镜面水光/丝绒哑光/柔雾唇泥/缎光绸缎）Canvas 2D 手臂试色绘制、900×1200 3:4 战绩海报导出、首页 6 色系预览与选择、30s 实时对局（含 Fever 状态与微差矩阵）、结算页（含 AI 毒评与 PK 码）、60 支图鉴弹窗与全服日榜弹窗。

### 6.2 校验标准
- [x] 卡面与落地页全部通过 `opencard-lint`/`taro-eslint`/`tsc`/构建；视图层严格只读消费 `useColorGame` 状态，无直接篡改核心数据。

---

## 步骤 7：外部系统对接

> **步骤编号**：步骤 7
> **目标**：在服务端 `server/src/color-challenge/` 完成全态卡面下发、排行榜、真人异步 PK、全网口红翻车率及抖音内置 AI 毒评接入，且弱网/无权限/异常分支均有平滑兜底。

### 7.1 执行动作
1. 实现 `server/src/color-challenge/color-challenge.service.ts`：复用同源 `buildDailyCardWarmupPack` 生成当日 3 题热身 + 全网翻车率全态 `CardData`（供 `ALL /api/dy_card/data` 返回）；维护全服日榜/总榜、2000 条上限的 PK 战书与 60 支口红翻车率累计。
2. 实现 `server/src/color-challenge/ai-review.service.ts`：调用抖音平台内置文本模型 `@open-dy/ai_coding_sdk/ai_platform_llm`（`doubao-seed-2.0-lite-260215`，由平台网关托管鉴权无需外部 Key），结合本局得分/段位/连击/错题生成 1–2 句时尚主编毒舌点评；任何网络、超时或无模型权限异常均自动降级为对应段位静态金句。
3. 注册 `ColorChallengeController` 路由：`POST /api/color-challenge/run-submit`、`GET /api/color-challenge/leaderboard`、`GET /api/color-challenge/pk/:code`、`POST /api/color-challenge/ai-review`，并通过路由一致性分析器校验（4 条客户端静态路由 100% 匹配）。

### 7.2 校验标准
- [x] 动态探针 `/api/dy_card/data` 返回 `success=true`；前后端路由一致性校验通过；所有异步接口均含超时/异常兜底，不卡死主流程。

---

## 步骤 8：整合联调 + 功能回归测试

> **步骤编号**：步骤 8
> **目标**：推送沙箱运行 `verify --full`、自动化操作卡面与落地页全流程并逐张人工检视截图，执行 7 项审美评分并修复发现的全部问题。

### 8.1 回归与视觉走查中发现并修复的 4 项问题
1. **首页试色画布白屏竞态 Bug（高危已修复）**：首轮 `landing.png` 发现首页试色框仅显示底色未绘制口红。排查根因为 `useCanvas2D` 在 `useReady` 与页面 `useEffect` 双次触发 `initCanvas`，第二次重新赋值 `canvas.width = logicalWidth` 清空了已绘制内容。已升级 `src/lib/canvas-game.ts`（仅尺寸变化时重设 + 暴露递增 `canvasEpoch`），复测 `landing-v2.png` 首帧精准渲染 `#101 烂番茄红 · 镜面水光` 笔触与高光。
2. **对局页题干与试色画布垂直空隙过大（已修复）**：首轮 `landing-play.png` 因外层 `flex-1 justify-between` 拉伸导致中间出现明显留白。改为紧凑 `flex-col gap-4` + 底部分割线，`landing-play-v2.png` 布局紧致且拇指热区舒适。
3. **卡面第 3 题 3×3 矩阵偏小（已修复）**：`face-step3.png` 中矩阵受 `max-height: 28vh` 限制尺寸偏小；调整为 `66vw / max 48vh` 并居中对齐，`face-step3-v2.png` 单元格由 32px 增至 60px，饱满易点。
4. **卡面热身结果页说明文案单字孤行折行（已修复）**：`face-result.png` 末字「评」单独折行；精简为 `6 大色系专场 · 60 支图鉴 · 全服日榜 · AI 毒评`，`face-result-v2.png` 单行完整居中呈现。

### 8.2 7 项审美视觉评分表（终版截图复查）

| 评估项 | 评分（1–5） | 视觉证据与观察（基于终版 `card.png` / `face-step3-v2.png` / `face-result-v2.png` / `landing-v2.png` / `landing-play-v2.png`） |
| :--- | :---: | :--- |
| **1. 主视觉** | **5 / 5** | Feed 顶部 5 支黑金丝绒高定口红放射构图吸睛；落地页首页与对局页 Canvas 2D 唇刷+4 种真实质地（水光/唇泥/哑光/缎光）试色笔触成为绝对视觉焦点 |
| **2. 主题氛围** | **5 / 5** | 卡面深酒红丝绒（`#693033`）搭配香槟金徽章，落地页暖象牙底配玫瑰酒红主按钮，高定美妆实验室（PANTONE LAB）调性高度统一 |
| **3. 背景利用** | **4.5 / 5** | Feed 9:16 算色遮罩与卡面半透明深酒红玻璃卡片自然衔接，上部 5 支口红完整露脸无遮挡，下部卡片与宿主「不感兴趣 / 测完整30秒」按钮协调过渡 |
| **4. 层次与质感** | **4.5 / 5** | 清晰 1px 半透明描边圆角卡片、肤色试色台渐变、膏体色块双层边框、镜面高光与唇泥颗粒质感层次分明 |
| **5. 文字处理** | **4.5 / 5** | 标题/副标题/色号字号层级拉开明显，高对比度易读；已修复结果页孤字折行，全页 0 截断溢出 |
| **6. 交互反馈** | **4.5 / 5** | 卡面点击自动切题并展示翻车率/正误反馈（A→A→B→结果 3 步闭环实测跑通）；落地页点击立即切入 30s 倒计时，含边框闪烁、正误高亮、连击 Fever 变色、震动与 5 组短音效 |
| **7. 记忆点** | **5 / 5** | 真实 60 支无商标热门色号 + 「全网 XX% 在此翻车」共鸣条 + 3×3 姐妹色微差矩阵 + 专属 AI 毒评与 6 位同题 PK 码，强社交分享钩子 |

---

## 步骤 9：性能、规范检查 & 代码整改

> **步骤编号**：步骤 9
> **目标**：完成上线前 12 项门禁自查、资源体积审查与日志零报错确认。

### 9.1 校验结果汇总
- [x] `interest-card-cli verify --full`：**exitCode 0**（`feed-card`、`opencard`、`taro-tt`、`server`、前后端 4 条路由一致性、动态 `/api/dy_card/data` 全绿）。
- [x] `interest-card-cli publish check --json`：**`canSubmit: true`**，全部 11 项检查（`eligibility / app_id / app_name / summary / app_icon / in_flight / code_version / app_config / feed_card / feed_assets / local_synced`）均为 `ok: true`（`codeVersion: V13`）。
- [x] `interest-card-cli logs --errors --json`：`matched: 0, lines: []`（0 运行时报错）。
- [x] `node scripts/sync-shared.mjs --check`：`OK: 1 card(s), 11 code file(s), 5 asset(s) in sync with shared/`。
- [x] 资产体积审计：落地页本地图片最大 `empty.png` 8.3 KB，5 个 WAV 音效总计 9.5 KB，应用图标 200×200 PNG 43.8 KB，100% 远低于 100 KB 单图红线，无 `web-view`，无 Base64 内联膨胀。
- [x] 12 项官方上线门禁对照（标题 9 字 ≤10、CTA 5 字 ≤6 且无“继续”、200×200 图标、操作 ≤3 步、清晰圆角边框、算色遮罩、无白屏死按钮）全部满足。

---

## 步骤 10：交付文档 + 遗留风险汇总

### 10.1 最终交付物与关键文件清单

| 模块层级 | 文件路径（相对仓库根目录） | 职责说明 |
| :--- | :--- | :--- |
| **公共纯数据引擎（SSOT）** | `shared/color-challenge-core/{types,shades.config,color-math,game-model,index}.ts` | 60 色号、CIEDE2000、口红色域守卫、双题型调度、30s 状态机、6 位 PK 码、卡面 3 步热身 |
| **公共平台桥接与素材** | `shared/api/dy-microapp-bridge.ts`<br>`shared/assets/audio/{tap,correct,fever,wrong,finish}.wav`<br>`shared/assets/raw/lipstick-icon-1024.png`<br>`shared/assets/manifest.json` | 抖音存储/震动/亮屏/音效池/海报保存相册桥接；5 个预合成 WAV 短音与同步清单 |
| **同步与单元测试脚本** | `scripts/sync-shared.mjs`<br>`scripts/test-color-challenge-core.mjs` | 一键同步与漂移校验；与源项目 60 色号 & 90 题确定性数值对拍测试 |
| **视觉设计规范与外壳配置** | `01-lipstick-color-challenge/DESIGN.md`<br>`01-lipstick-color-challenge/feed/feed-card.json` | 高定酒红美妆设计规范；Feed 卡片配置（`#693033` 主色、背景 CDN、`PageURL`、CTA） |
| **兴趣卡卡面（OpenCard）** | `01-lipstick-color-challenge/opencard/card-data/types.ts`<br>`01-lipstick-color-challenge/opencard/src/pages/index/{index.tsx,index.css}` | 3 步极速口红试炼 + 预览段位 + `preloadMiniApp` + 跳转交接 |
| **落地页（Taro + React）** | `01-lipstick-color-challenge/src/hooks/use-color-game.ts`<br>`01-lipstick-color-challenge/src/services/color-challenge-api.ts`<br>`01-lipstick-color-challenge/src/lib/{canvas-game.ts,swatch-canvas.ts,dy-microapp-bridge.ts}`<br>`01-lipstick-color-challenge/src/components/ui/{button.tsx,input.tsx}`<br>`01-lipstick-color-challenge/src/pages/index/{index.tsx,index.config.ts}` | 30s 完整挑战主视图、4 质地试色画布、900×1200 战绩海报、60 支图鉴、PK 战书与全服日榜 |
| **服务端（NestJS 开放域）** | `01-lipstick-color-challenge/server/src/color-challenge/{ai-review.service,color-challenge.service,color-challenge.controller,color-challenge.module}.ts`<br>`01-lipstick-color-challenge/server/src/card-data/{card-data.types,card-data.service,card-data.module}.ts` | `ALL /api/dy_card/data` 全态卡面下发、战绩提交、日榜/总榜、PK 战书、平台内置 AI 毒评 |
| **项目文档** | `docs/migration-plan-color-challenge.md`<br>`docs/douyin-platform-capabilities.md`<br>`docs/interest-card-release-gate.md` | 10 步迁移报告、纯抖音平台能力手册、上线门禁自查清单 |

### 10.2 线上配置信息摘要
- **项目名称**：`30秒口红色感挑战`
- **Project ID**：`card_7715395038796221225_ext`
- **AppID / CardAppID**：`tt34f94244aa898ade01` / `tt14e3625e8a93aac622`
- **创作者中心详情页**：`https://creator.douyin.com/creator-micro/ai-application/project/detail/card_7715395038796221225_ext`
- **当前已推送代码版本**：`V13`（`publish check` 全部通过，尚未 `publish submit`）

### 10.3 已知差异、遗留风险与后续维护注意事项

| 编号 | 类型 | 说明与影响 | 建议后续动作 |
| :---: | :---: | :--- | :--- |
| **L-01** | **持久化存储（中）** | 沙箱当前未触发平台数据库初始化工具（`[mysql-gate] 未就绪`），因此 `ColorChallengeService` 当前采用内置 6 支热门色号翻车基线的**内存态存储**（支持全服日榜、PK 战书与翻车率实时读写，零崩溃）；但服务端容器重启后内存榜单与历史 PK 记录会清空 | 如需跨容器重启长期保留榜单与 PK 记录，可在创作者中心网页端为本项目初始化平台数据库后，将 `ColorChallengeService` 的 `Map` 替换为 MySQL/云数据库 Repository（实体字段已按步骤 3.1.2 预留） |
| **L-02** | **内置 AI 模型真机配额（低）** | `AiReviewService` 已接入平台内置 `doubao-seed-2.0-lite-260215` 网关（0 外部 Key 成本）；若真机生产环境出现配额耗尽或响应超时，前端与服务端已做双层兜底，自动平滑回退至 9 档原版毒舌金句 | 上线后可在真机完整跑 1 局 30s 实测结算页 AI 点评返回延迟，必要时可调大/调小超时阈值 |
| **L-03** | **Feed 背景音乐策略（低）** | 平台 `feed-card` 静态校验强制要求 `BgMusicUrl` 为非空 `https://` 链接，因此已选用抖音官方曲库轻快时尚器乐（而非留空） | 如需更换更贴合的 BGM，可在创作者中心背景音乐设置页直接替换 |
| **L-04** | **真机终检与提审（必做）** | 沙箱浏览器已验证全部交互与视觉，但在正式提审前建议扫码体验真机触感震动、5 组短 WAV 音效与「保存 3:4 战绩海报到相册」权限弹窗 | 确认真机体验无误后，执行 `interest-card-cli publish submit` 提交抖音审核 |

