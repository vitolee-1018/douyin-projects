# Phase 1：环境准备与抖音兴趣卡官方规范调研

## 1. 本地开发环境检查结果

| 检查项 | 官方要求 | 实际环境 | 状态 |
| --- | --- | --- | --- |
| Node.js 版本 | `>= 22` | `v24.22.2` | ✅ 满足 |
| npm 版本 | 可用 | `11.19.1` | ✅ 满足 |
| `interest-card-cli` | 最新 `@beta` | 已从 `0.1.2` 升级至 `0.1.3` | ✅ 最新 |
| 创作者中心登录态 | 有效授权 | 已登录，`interest-card-cli list --json` 返回 `ok: true` | ✅ 已授权 |
| 官方配套 Skills | 7 份完整 Skill | `pull` 自动同步至 `02-cat-dessert-shop/.agents/skills/`，同步核对 CLI 0.1.3 内置副本 | ✅ 完整加载 |

## 2. 已系统学习的官方 Skill 与核心规范要点

本次实际阅读并逐条落实以下 7 份官方 Skill 及其 `references/`：

1. **`douyin-interest-card-cli`（入口与执行规则）**
   - 主题准入校验：《猫猫甜品屋》为纯休闲治愈二合模拟经营游戏，不涉及金融、医疗、社交 UGC 论坛、棋牌赌博、广告营销、三方引流等任一受限领域，**明确准入**。
   - 工程新建顺序：`create --blank` → `pull` → 立刻 `rename` 并更新 `feed/feed-card.json` 顶部标题与 `BgmConfig`。
   - 素材与配乐规范：卡片和落地页只使用平台返回且不带时效参数的 https 地址或项目静态资源；背景图必须严格走 16:9 横图 → 平台取主色 + 拼 9:16 算色遮罩 → 上传四步法；配乐默认由平台生成纯器乐写入 `BgMusicUrl` 并配置 `BgmConfig`；所有需平台完成的事项（素材上传、背景图后三步、配乐生成、图标与搜索词保存）合并为**一条 `reply`** 执行。
   - 验收与审美评审：本地改动 `push` → `verify [--full]` → `browser open/shot/act/snap` 真实目检 + 控制台零 error 检查 + 7 维度审美评分（各项 ≥ 4 分）。

2. **`douyin-interest-card-generate`（实现与数据协议）**
   - **服务域判定**：本作品不调用任何抖音封闭域私域高敏 OpenAPI（如用户主页/关注/视频列表等），保持在**开放域（`config/card-routing.json` 中 `serviceDomain: "open"`）**，CardData 与 `/api/dy_card/data` 落在 `server/`。
   - **CardDataModel（SSOT）**：先定义 `opencard/card-data/types.ts` 并同步至 `server/src/card-data/card-data.types.ts`；`ALL /api/dy_card/data` 一次下发全态 `views`（`initial` + `result`）；前端按 `stateData → userInitialData → network` 优先级消费（`resolveCardData`）。
   - **OpenCard (`opencard/`) 硬约束**：
     - 固定 Widget，禁止纵向滚动、禁止 `onTouchMove`/拖拽手势、禁止 CSS `@media`、禁止 `pointer-events`、禁止伪元素 `::before`/`::after`、禁止结构伪类、禁止 DOM SVG、禁止 TailwindCSS。
     - 所有实例 API 必须通过组件顶层 `useCardTaro((taro) => ...)` 获取，禁止 root `Taro.xxx` 或全局 `tt`。
     - 凡调用 `navigateToMiniProgram(taro, { path })` 跳落地页，必须在 `useReady` + `useDidShow` 均到达后调用一次 `taro.preloadMiniApp({ appList })`。
     - 根节点 `.widget-root` 必须保留 `--widget-bg`、1px 边框、`border-radius: 12px` 与 `Actual FMP` 标注（`__lynx_timing_flag`）。
   - **落地页 (`src/`) 硬约束**：
     - Taro + React + TailwindCSS（WebView profile），禁止写 `Taro.getEnv() === WEB` 双端兼容分支；禁止带固定 `px` 的 Tailwind 任意值（如 `w-[340px]`、`text-[14px]`）。
     - 顶部胶囊避让统一使用 `<CustomNavSpace />`，页面级 `index.config.ts` 显式声明 `navigationBarTextStyle: 'black'`（暖奶油浅色顶部），禁止调用 `setNavigationBarTitle` 等导航修改 API。
     - `src/pages/**` 禁止从 `@tarojs/components` 直接导入 `Button`/`Input`/`Switch`/`Slider`/`Progress`，通用控件统一使用 `@open-dy/vibecoding-sdk-taro/ui/*`，图标使用 `@open-dy/lucide-taro`。
   - **Canvas 2D 生命周期硬约束（`canvas-2d.md`）**：
     - 通过 `Taro.createSelectorQuery()` 查询 `node` + `size` + `boundingClientRect()`，按实际容器宽高 × DPR（上限 2~3）设置物理缓冲区并用 `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` 映射逻辑坐标。
     - 渲染循环遵守 `useDidHide` 立即暂停（pending rAF/Timer 归零）与 `useDidShow` 幂等恢复；`fillText` 前显式重置 `fillStyle` 为不透明色；overlay 与 Canvas 的 `pointerEvents` 严格隔离。

3. **`douyin-interest-card-capability`（客户端 API 与 Flow 索引）**
   - 核实了 `microapp` 侧 `Taro.getStorageSync/setStorageSync`、`Taro.vibrateShort`、`Taro.setKeepScreenOn`、`Taro.createInnerAudioContext`、`Taro.showShareMenu`、`useShareAppMessage`、`microapp-canvas-save-image`（Canvas V2 `toDataURL` → `FileSystemManager.writeFile` → `saveImageToPhotosAlbum` + `onNeedPrivacyAuthorization`）。
   - 核实了 `opencard` 侧闭合白名单（无 `vibrateShort`、`showToast`、`setKeepScreenOn`、`navigateTo`）。

4. **`douyin-interest-card-design` & `douyin-interest-card-optimize`**
   - 卡面 300px / 436px 双槽高预算核算；不重复宿主标题与宿主底部入口；卡面核心操作 ≤ 3 步并形成完整闭环。
   - 单张图片体积严格控制 `< 100 KB`，避免大图 Base64 内联膨胀，首屏只执行必要工作。
