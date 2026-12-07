# 抖音兴趣卡平台能力映射与核实清单

> 所有条目均基于 `@open-dy/interest-card-cli@0.1.3` 随包 `douyin-interest-card-capability`、`douyin-interest-card-generate`、`douyin-interest-card-cli` 实际文档核验，无猜测接口。

| 能力 | 官方是否支持 | 实现方式（按抖音官方规范） | 降级方案 |
| --- | :---: | --- | --- |
| **卡面交互** | ✅ 支持（受限白名单） | `opencard/` OpenLynx Widget，使用白名单组件（`View`/`Text`/`Image`/`Button`）与离散点击事件（`onClick`）实现 2 步点击二合轻互动；禁止纵向滚动、长按与 `onTouchMove` 拖拽 | 复杂拖拽合并与 6×7 完整棋盘统一收敛至落地页，卡面专注 2×2 点击二合体验 |
| **落地页** | ✅ 完整支持 | `src/` Taro + React + TailwindCSS 小程序页面，支持 Canvas 2D (`type="2d"`) 完整 6×7 拖拽/点击合并棋盘、实景橱窗、全部弹窗与拍照模式 | Canvas 初始化采用最多 8 次指数退避重试，极端失败展示清晰重试提示 |
| **页面跳转与数据传递** | ✅ 支持 | 1) 宿主底栏 CTA 按 `feed/feed-card.json` 的 `ContentInfoList[0].PageIndex` 进落地页；<br>2) 卡内完成互动后调用 SDK `navigateToMiniProgram(taro, { path: 'pages/index/index?...' })`（配合 `useReady + useDidShow` 一次性 `taro.preloadMiniApp`）；<br>3) **双通道交接**：卡面每次点击合并即时写入 `taro.setStorageSync('cbm_card_handoff_v1', ...)`，并附带 `path` query 参数，落地页 `useLoad` 合并读取 | 任一通道缺失时自动读取另一通道；若用户直接从搜索/冷启动进入落地页，正常初始化标准开局不报错 |
| **本地存档** | ✅ 支持 | 落地页统一封装 `Taro.getStorageSync` / `Taro.setStorageSync`（Key：`cbm_save_v2`，紧凑 JSON < 3 KB）；卡面使用 `useCardTaro` 实例的 `taro.getStorageSync` / `taro.setStorageSync` | 读写异常 try-catch 兜底；存档损坏或高版本不兼容时自动安全回退初始状态并保留错误日志 |
| **云端存档** | ⚠️ 条件支持（需开通平台库） | 平台托管 `server/` 支持抖音云 MySQL 或云数据库（由 `DATABASE_TYPE` 决定，须经平台端首次开通）。当前项目默认无强制开库需求，已预留服务端 API 接口与内存态/扩展点 | 首版以本地持久存档为主真源（离线秒开、零丢失），同时在 `server/` 提供轻量店铺快照分享码/日榜服务（带优雅内存兜底） |
| **用户身份** | ✅ 支持（按需） | 仅展示头像昵称可用 `open-data`；业务读取须在用户点击同步栈调用 `tt.getUserProfile`；服务端请求头自动透传 `x-tt-openid`（开放域） | 本作品纯单机治愈经营无需强制登录授权；卡面严禁触发登录授权弹窗；店名由用户页内自定义（默认「我的猫猫甜品屋」） |
| **排行榜** | ⚠️ 无原生内置接口（需自建服务端） | 抖音兴趣卡无小红书式 `miniTool.submitScore/getRankList` 原生榜单 API；需通过开放域 `server/` 接口（`POST /api/cat-dessert/rank/submit` + `GET /api/cat-dessert/rank/list`）承接星数总榜与今日品鉴榜 | 无 DB 时以服务端轻量内存榜 + 预置 NPC 店长基准榜 + 本地个人历史最佳成绩兜底，确保榜单弹窗真实可用且网络异常时不白屏 |
| **图片生成与导出** | ✅ 支持（落地页） | 落地页遵循官方 Flow **`microapp-canvas-save-image`**：Canvas 2D `canvas.toDataURL('image/png')` → `Taro.getFileSystemManager().writeFile`（写入 `USER_DATA_PATH`）→ `Taro.saveImageToPhotosAlbum` + `Taro.onNeedPrivacyAuthorization` 隐私授权回调 + `finally` 清理临时文件 | 模拟器环境自动触发下载或提示截图保存；权限拒绝时提示具体原因并保留重试按钮 |
| **分享能力** | ✅ 支持（落地页） | 落地页启用 `Taro.showShareMenu({ withShareTicket: true })` + `useShareAppMessage`（支持好友卡片转发携带店铺参观快照参数 `visit=<compact>`，以及 `Button openType="share" dataChannel="video"` 拍抖音） | 原小红书 `postNote` / `interactionOpenApi` 评论区发图彻底移除，改版为抖音原生「转发好友串门」+「保存 3:4 拍立得」+「拍抖音」 |
| **音频与震动** | ✅ 落地页支持 / ⚠️ 卡面受限 | 1) **背景音乐**：严格仅在 `feed/feed-card.json` 配置 `BgMusicUrl` + `BgmConfig`，由宿主统一播控（禁止在代码内自建 BGM 播放器）；<br>2) **短音效**：落地页采用实体 `.wav` 预合成音效 + `MiniappAudioPlayer`（`InnerAudioContext` 轮询池 + `obeyMuteSwitch: false` + `onCanplay` 就绪播）；<br>3) **震动**：落地页 `Taro.vibrateShort`（60ms 节流）；卡面无 `vibrateShort` | 静音开关持久化且使用明确双态文案（`音效开 / 音效关`）；切后台 `useDidHide` 自动停音，卸载 `destroy()` 回收全部音频实例 |

## 平台差异与小红书专属 API 清理对照

| 原小红书实现 (`xhs-bridge.js`) | 抖音兴趣卡处理策略 |
| --- | --- |
| `xhs.launchOptions.miniToolEnv.buildVersion` 版本判断 | ❌ **彻底删除**（抖音无需小红书 9.46/9.51/9.55 版本号判定） |
| `xhs.miniTool.getWindowInfo` 胶囊避让 | 🔄 **替换**为模板官方 `<CustomNavSpace />` + 页面级 `navigationBarTextStyle: 'black'` |
| `xhs.miniTool.getStorage/setStorage` | 🔄 **替换**为 `shared/api/dy-microapp-bridge.ts`（`Taro.getStorageSync/setStorageSync`） |
| `xhs.miniTool.submitScore/getRankList/getMyRank` | 🔄 **重构**为开放域 `server/` 轻量榜单接口 + 本地个人最佳兜底 |
| `xhs.miniTool.postNote` 一键发小红书笔记 | ❌ **删除**，替换为抖音原生 `Button openType="share"`（分享好友 / 拍抖音）与保存高清拍立得 |
| `xhs.miniTool.interactionOpenApi` + `miniToolSnapshotInfo` 评论区串门 | 🔄 **重塑**为抖音好友转发直连串门（`useShareAppMessage` path 携带紧凑店铺快照 query，好友点开即进「串门参观模式」） |
| `xhs.miniTool.rewardAuthor` / `setCloseRetentionEnabled` | ❌ **彻底删除**（抖音兴趣卡无赞赏挽留接口，且首版严守非营销红线） |
| `AudioContext` 实时 Web Audio 波形合成 (`audio.js`) | 🔄 **替换**为预合成实体短 `.wav` 音效文件 + `InnerAudioContext` 轮询池（满足真机稳定性红线） |
| `document.createElementNS(SVG)` (`ui-icons.js`) | 🔄 **替换**为落地页 `@open-dy/lucide-taro` 图标库 + 卡面纯位图/CSS 图形 |
