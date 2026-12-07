# 已知限制、平台差异取舍与后续演进建议

## 1. 抖音兴趣卡平台客观能力限制

1. **卡面禁止拖拽与长按**：
   - OpenLynx 固定 Widget 严禁业务层 `onTouchMove` / 拖拽手势及长按主交互。
   - **应对方案**：卡面重构为「2 步点击配对二合」轻互动（点两枚相同甜品瞬间合成升级），完整 6×7 棋盘的自由拖拽合并在落地页完整提供。
2. **卡面不支持 `vibrateShort` 与 `showToast`**：
   - OpenCard API 白名单不包含震动和 Toast。
   - **应对方案**：卡面采用高辨识度视觉反馈（选中描边高亮、合成缩放跃起、猫咪气泡文案与错误轻提示条）；落地页完整启用 60ms 节流震动与短音效。
3. **无小红书原生 `postNote` / `interactionOpenApi` 评论区串门 / `rewardAuthor`**：
   - 小红书评论区 `miniToolSnapshotInfo` 串门与笔记发布、赞赏挽留均为小红书私有容器接口，抖音兴趣卡不具备对应接口，且首版严守非营销红线。
   - **应对方案**：彻底移除小红书私有接口；用抖音原生 `useShareAppMessage`（分享卡片 path 携带紧凑店铺快照实现好友直连串门）+ `microapp-canvas-save-image`（保存高清 3:4 拍立得）+ `Button openType="share" dataChannel="video"`（拍抖音）承接传播闭环。
4. **小程序真机不保障浏览器 Web Audio `AudioContext` 波形合成**：
   - 原 `audio.js` 依赖浏览器 `AudioContext` 实时振荡器，在抖音小程序真机端存在无声风险。
   - **应对方案**：离线预合成 6 款轻量化实体 `.wav` 烘焙/猫咪短音效文件，使用 `InnerAudioContext` 轮询池（`MiniappAudioPlayer`）播放；背景音乐严格交由 `feed/feed-card.json` 的 `BgMusicUrl` + `BgmConfig` 由宿主统一播控。
5. **排行榜无云端持久化数据库（默认未开通 DB 时）**：
   - 抖音云 MySQL / 云数据库需经平台端首次确认开通 `DATABASE_TYPE`。
   - **应对方案**：首版在开放域 `server/` 提供真实 `/api/cat-dessert/rank/*` 接口（内存态 + 8 位猫咖 NPC 店长基准榜），配合客户端本地个人最佳记录，确保榜单功能真实可交互、弱网零白屏；后续如需跨重启全服持久化排行，可通过平台端开通数据库后直接替换存储适配器。

## 2. 后续演进建议

- 若后续需支持跨设备云端同步存档与全服持久化总榜，可在创作者中心开通抖音云数据库（`cloud_database` 或 `mysql`），在 `server/src/cat-dessert/` 中无痛接入真实表/集合存储（已预留标准 DTO 与服务边界）。
- 若后续计划升级为「个人页作品」，可按 `douyin-interest-card-cli` 的个人页作品升级规范补充 `post` 场景右侧操作列避让及平台封面制作。
