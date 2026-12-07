# Phase 4：跨平台技术架构设计

## 1. 整体分层架构

遵循「纯核心与视图解耦、公共能力单一真源、平台适配独立封装」原则，工程拆分为四层：

```text
douyin-projects/
├── shared/
│   ├── cat-dessert-core/              # [核心层] 平台无关纯 TypeScript（零 DOM / 零 SDK）
│   │   ├── types.ts                   # 完整类型定义（含 Save v2 与 CardHandoff）
│   │   ├── catalog.ts                 # 28 物品 / 5 区域 / 6 猫 / 15 成就 / 卡面每日试玩
│   │   ├── merge-engine.ts            # Merge-2 全部规则、防死锁、存档 v1->v2 迁移
│   │   └── index.ts
│   ├── api/dy-microapp-bridge.ts      # [平台公共层] 存储 / 震动 / 常亮 / 分享 / 音效池
│   └── assets/audio/cat-*.wav         # [短音效资产] 预合成实体 WAV 短音效
│
├── scripts/
│   ├── sync-shared.mjs                # 显式同步 shared/ -> 02-cat-dessert-shop/（支持 --check）
│   └── test-cat-dessert-core.mjs      # Node 原生纯核心引擎单元测试（13 项断言）
│
└── 02-cat-dessert-shop/               # [独立 CLI 兴趣卡工程]
    ├── DESIGN.md                      # 视觉方向 + 卡面/落地页设计真源
    ├── config/card-routing.json       # serviceDomain: "open"（开放域）
    ├── feed/feed-card.json            # 兴趣卡外壳（标题/CTA/9:16背景/PrimaryColor/BGM）
    ├── opencard/                      # [卡面层] OpenLynx 轻互动 Widget
    │   ├── card-data/types.ts         # CardDataModel SSOT
    │   └── src/pages/index/           # 「帮小猫合出今日招牌甜品」2 步点击二合 + 双通道交接
    ├── src/                           # [落地页层] Taro + React + TailwindCSS 完整游戏
    │   ├── core/                      # 由 shared/cat-dessert-core 同步
    │   ├── lib/
    │   │   ├── dy-microapp-bridge.ts  # 抖音通用桥接层
    │   │   ├── cat-platform-adapter.ts# 业务平台适配（存档/榜单/相册导出/分享串门/音频）
    │   │   ├── bakery-painter.ts      # Canvas 2D 奶油绘本绘制器（水彩图集 + 矢量兜底）
    │   │   ├── canvas-game.ts         # Canvas V2 DPR 初始化 + 生命周期安全调度
    │   │   └── art-urls.ts            # 平台 CDN 素材地址集中管理
    │   ├── components/                # 模块化 UI：订单栏、装修/猫咪/图鉴/冰箱/补给/成就/品鉴/榜单抽屉、拍照模式、新手引导
    │   └── pages/index/               # 一镜双屏完整游戏主页
    └── server/                        # [开放域服务端] NestJS
        └── src/
            ├── card-data/             # ALL /api/dy_card/data（全态 CardData 下发）
            └── cat-dessert/           # 每日试玩组装 + 轻量榜单 API（含内存/基准兜底）
```

## 2. 渲染架构决策（为什么保留 Canvas 2D）

- **落地页棋盘与实景橱窗**：保留双 Canvas 2D（`#shop-canvas` + `#board-canvas`）+ 拍照模式按需挂载 `#photo-canvas`：
  1. 完整复用原项目 `bakery-painter.js` 的 5 区域分块渐进翻新遮罩、6 只猫咪呼吸/踩奶/Fever 欢呼动画、6×7 棋盘弹跳/连线/星尘粒子/拖拽浮影与 1080×1440 拍立得合成。
  2. 严格按 `canvas-2d.md` 适配抖音小程序 Canvas V2：`Taro.createSelectorQuery()` 获取 `node` 与 `boundingClientRect()`、使用 `canvas.createImage()` 加载平台 CDN 水彩图集（零 `window.Image` / `document.createElement`）、物理像素按 `dpr`（上限 2）缩放、`useDidHide` 强制清零 rAF/Timer 并按需重绘（棋盘静止 0 FPS，橱窗低频陪伴绘制）。
  3. **操作双支持（拖拽 + 点击二合）**：在小程序 Canvas 触摸事件中同时支持**丝滑拖拽合并**与**点选两格点击合并**（兼顾不同玩家习惯及沙箱浏览器精准点击验收）。
- **卡面 (`opencard/`)**：不滥用 Canvas，采用 OpenLynx 原生 `View + Text + Image` + CSS `transform/opacity` 动效构建 2×2 奶油烘焙盘，确保首屏加载 `< 1s`、点击反馈 `< 50ms`、在 300px 与 436px 槽高下零裁边、零重叠、清晰锐利。

## 3. 音频与触感架构

- **BGM**：完全交由 `feed/feed-card.json` 的 `BgMusicUrl` + `BgmConfig`（`auto_play: true, landing_behavior: "pause", bgm_ducking_volume: 0.2`）由抖音宿主播放，代码内零 BGM 播放器。
- **游戏短音效**：使用 Node 脚本按原项目 `audio.js` 五声音阶配方离线生成 6 个轻量化实体 `.wav` 文件（`spawn`/`merge`/`webbreak`/`order`/`catpet`/`unlock`，每个 4–12 KB），同步至 `src/assets/audio/`，由 `MiniappAudioPlayer` 通过 `InnerAudioContext` 轮询池播放；静音状态与 `state.muted` 双向同步，按钮展示完整双态文案「音效开 / 音效关」。
