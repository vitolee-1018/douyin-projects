# Phase 2：原项目全面审计与迁移资产清单

## 1. 原项目代码结构审计

原小红书小游戏位于 `rednote-tools/06-cat-dessert-shop/`，包含以下模块：

| 文件 | 体积 | 原职责 | 迁移处置策略 |
| --- | :---: | --- | --- |
| `dist/assets/catalog.js` | 24 KB | 28 种物品、5 条链、2 台母体、5 区域、6 只猫、滤镜、贴纸、15 成就、6 头衔、每日品鉴种子 | ✅ **100% 核心复用** → 迁移为纯 TS `shared/cat-dessert-core/catalog.ts`，清理 1 处「小红书网红店主」文案，新增 `getCardDailyDemoConfig` |
| `dist/assets/merge-engine.js` | 48 KB | 6×7 棋盘初始化、拖拽/合并、相邻破网、母体保底、15s Fever、幸运泡泡、连单礼盒、VIP、三餐补给、存档序列化 | ✅ **100% 核心复用** → 迁移为纯 TS `shared/cat-dessert-core/merge-engine.ts`，升级至 Save v2（兼容 v1）并新增 `applyCardHandoffBonus` |
| `dist/assets/bakery-painter.js` | 54 KB | Canvas 2D 水彩图集绘制 + 程序矢量兜底（甜品/6猫骨架/5区域实景/6×7棋盘/3:4拍立得） | 🔄 **适配复用** → 迁移为 `src/lib/bakery-painter.ts`，移除 `document.createElement('canvas')`、`window`、`小红书搜` 文案，适配小程序 `canvas.createImage()` 与 DPR 缩放 |
| `dist/assets/app.js` | 81 KB | DOM 操作、事件绑定、弹窗渲染、拍照交互、生命周期循环 | 🔄 **按 Taro/React 重构** → 拆分为落地页 `src/pages/index/index.tsx` 及模块化组件（橱窗、棋盘、订单、抽屉弹窗、拍照模式、新手引导） |
| `dist/assets/audio.js` | 6.5 KB | Web Audio API 实时合成 10 种拟音 + 震动节流 | 🔄 **平台替换** → 用脚本预合成 6 款烘焙/喵呜/叮咚短 `.wav` 音效文件，经 `MiniappAudioPlayer` (`InnerAudioContext` 轮询池) 播放 |
| `dist/assets/xhs-bridge.js` | 25 KB | 小红书专属 SDK 桥接（Storage/榜单/笔记/评论快照/赞赏） | ❌ **彻底移除** → 替换为 `shared/api/dy-microapp-bridge.ts` + 专属平台适配模块 `src/lib/cat-platform-adapter.ts` |
| `dist/assets/ui-icons.js` | 4.8 KB | DOM SVG 图标工厂 | ❌ **彻底移除** → 落地页改用 `@open-dy/lucide-taro`，卡面零 SVG |
| `dist/assets/style.css` / `index.html` | 28.5 KB | 暖奶油法式绘本样式表与静态壳 | 🔄 **样式体系承接** → 完整保留暖奶油 `#FDF6EC` / 可可棕 `#5B3E31` / 焦糖金 `#E89B4C` / 草莓粉 `#F07C8C` / 鼠尾草绿 `#7CB798` 视觉 Token，按 TailwindCSS + Lynx CSS 分别落地 |
| `tests/app.test.js` | 12 KB | 13 项 Node 单元测试（12 项核心逻辑 + 1 项 XHS 桥接） | ✅ **保留并升级** → `scripts/test-cat-dessert-core.mjs`（13 项纯 TS 断言全部通过，含 v1→v2 迁移与卡面交接） |

## 2. `design.md` 与真实代码不一致核对表（以真实代码与测试为准）

审计发现原 `design.md` 有多处滞后于实际迭代代码，迁移一律以**真实代码 + 单元测试通过行为**为唯一真源：

| 核对维度 | `design.md` 过时描述 | 真实代码事实 (`catalog.js` / `merge-engine.js` / `bakery-painter.js`) | 迁移采用口径 |
| --- | --- | --- | --- |
| **棋盘尺寸** | 多处残留「7×9 棋盘 / 63 格」 | 严格为 **6 列 × 7 行 = 42 格**（28 自由 + 10 蛛网 + 4 锁链） | 采用真实代码 `6×7 = 42` |
| **初始棋盘矩阵** | 表格中写 `R0C1=W:B2`, `R2C3=.`；文末附注另写 `R2C3=W:A2` | `createInitialBoard()` 精确为：`R0C2=C3(1)`, `R0C3=C2(1)`, `R1C0=A2(1)`, `R1C3=A3(1)`, `R1C5=C1(1)`, `R2C3=A2(1)`, `R5C0=C1(1)`, `R5C5=B1(1)`, `R6C1=E1(1)`, `R6C4=E1(1)` + 四角锁链 `E2/T2/T1/C4` + `G1/A1/A1/G2` | 采用真实代码（确保开局两步多米诺破网） |
| **美术资源形态** | 声称「纯程序矢量 + 仅 1 张 3KB 纸纹」 | 实际已升级为 **6 张水彩绘本原画素材**（`bg-old.jpg`, `bg-new.jpg`, `sprites.png`, `cats.png`, `locks.png`, `ui-icons.png`）+ 程序绘制瞬间兜底 | **保留全部水彩原画**，压缩优化至单图 `< 100 KB` 并上传抖音平台 CDN！ |
| **物品名称** | `C3=草莓奶油大福`、`A7=皇冠猫耳奶油大蛋糕`、`B6=云朵拉花下午茶套组` | `C3=草莓雪媚娘`、`A7=皇冠猫耳大蛋糕`、`B6=云朵拉花下午茶` | 采用真实代码命名 |
| **订单返体数值** | 声称快单 `+8~12⚡`、标准 `+16~22⚡`、高阶 `+28~40⚡` | 真实公式 `enByLv = [0,1,2,3,6,10,18,28]` + 链 C `+1`；开局三单为 `en: 3, 3, 4` | 采用真实代码数值（平衡防溢出） |
| **v1.1 真实新增系统** | `design.md` 未记载 | 真实代码已实现：**幸运泡泡 (`bubbleUntil`)**、**5 单连单礼盒 (`orderStreak`)**、**6 单 VIP 限时双倍单 (`vipOrder`)**、**每日三餐+30分钟补给 (`MEAL_SLOTS`)**、**15 项成就与 6 级头衔 (`ACHIEVEMENTS`)**、**图鉴首发现领奖 (`dexClaimed`)**、**5 步可跳过新手引导** | **全部完整迁移至 P1！** |

## 3. 视觉素材复用与瘦身清单

原项目图片总计 1.6 MB（`dist/assets/img/`），其中 4 张超过抖音兴趣卡单图 `< 100 KB` 红线，迁移处理策略如下：

| 素材文件 | 原尺寸与体积 | 抖音合规优化目标 | 托管方式 |
| --- | --- | --- | --- |
| `bg-old.jpg` | 960×540 / 95 KB | 优化至 ~72 KB（JPG q82） | 平台 CDN 上传（`upload-assets/` → 合并 reply） |
| `bg-new.jpg` | 960×540 / 106 KB | 优化至 ~82 KB（JPG q80） | 平台 CDN 上传 + 同步作为卡面 16:9 背景原图基底 |
| `sprites.png` | 896×512 (7×4×128) / 643 KB | 转为无损感透明 **WebP**（保持 896×512 精确坐标，实测 < 85 KB！） | 平台 CDN 上传（OpenLynx & 抖音小程序原生支持 WebP） |
| `cats.png` | 768×512 (3×2×256) / 492 KB | 转为透明 **WebP**（保持 768×512 精确坐标，< 80 KB！） | 平台 CDN 上传 |
| `locks.png` | 256×128 (2×1×128) / 45 KB | 保持 PNG / 转 WebP（< 25 KB） | 平台 CDN 上传 |
| `publish-assets/icon.png` | 1024×1024 / 2.4 MB | 等比缩放至 512×512 无水印 PNG（< 150 KB，符合图标 ≥200px & ≤2MB） | 平台基础信息 `appIcon` 上传保存 |
| 卡面 16:9 背景原图 | 新增生成/精裁 | 基于 `bg-new.jpg` 或高精 16:9 奶油法式甜品屋场景横图 | 交平台执行「背景图四步」取主色 + 拼 9:16 算色遮罩 |
| 卡面单品切图（3~4 张） | 从 `sprites.png` & `cats.png` 裁切 | 单张透明 PNG/WebP（128×128 / 256×256，单图 < 18 KB） | 供 OpenCard 卡面 `Image` 直接渲染（零 CSS 精灵偏移风险） |
