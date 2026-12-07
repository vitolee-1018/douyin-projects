# 已知限制、平台差异取舍与后续演进建议

## 1. 抖音兴趣卡平台客观能力限制与应对

1. **卡面禁止拖拽与长按**：
   - OpenLynx 固定 Widget 严禁业务层 `onTouchMove` / 拖拽手势及长按主交互。
   - **应对方案**：卡面重构为「2 步点击配对二合」轻互动（点两枚相同甜品瞬间合成升级），完整 6×7 棋盘的自由拖拽合并在落地页完整提供。
2. **卡面不支持 `vibrateShort` 与 `showToast`；跨 AppID 跳转宿主原生 CTA 不透传动态参数**：
   - 卡面（`CardAppID: ttba88cc3524f8d40122`）与落地页（`AppID: tt5a8e2c33c4fe340501`）为独立 AppID，宿主底部按钮不携带试玩结果参数。
   - **应对方案**：卡面采用高辨识度视觉反馈（选中高亮、缩放跃起、猫咪气泡与精简错配提示），结果页保留唯一有效的卡内主按钮「领迎新礼进店」（`navigateToMiniProgram` + 1 秒防连点锁），宿主底部按钮区分为「直接进店」。
3. **无小红书原生 `postNote` / `interactionOpenApi` 评论区串门 / `rewardAuthor`**：
   - **应对方案**：彻底移除小红书私有接口；用抖音原生 `useShareAppMessage`（分享卡片 path 携带紧凑店铺快照实现好友直连串门）+ `microapp-canvas-save-image`（保存高清 3:4 拍立得）+ `Button openType="share" dataChannel="video"`（拍抖音）承接传播闭环。
4. **原生关注能力（`followAwemeUser` / `checkFollowAwemeState` / `<aweme-user-card>`）依赖后台绑定抖音号与能力白名单**：
   - 兴趣卡落地页顶部导航栏自带的关注条由抖音宿主托管，业务代码无法主动唤起或读取关注回调；而可编程关注 API 需在抖音开放平台后台绑定抖音号并申请能力白名单，未开通时调用会返回 `106501` / `106505` / `21104`。
   - **应对方案**：在 `cat-platform-adapter.ts` 封装 `followAwemeUserSafe()`（带 4.5s 超时守卫）——体力耗尽点击「关注加满」时优先尝试拉起原生关注窗，若当前尚未绑定或未开通权限则无缝降级为顶部轻提示引导「点左上角关注」并直接完成回满，确保零报错卡死；待后台绑定指定 `awemeId` 并开通权限后即可直接传入启用。
5. **端侧不保障 Web Audio `AudioContext` 波形合成**：
   - **应对方案**：离线预合成 6 款 16-bit PCM `.wav` 烘焙/猫咪短音效，通过 `shared/api/dy-microapp-bridge.ts` 中的 `MiniappAudioPlayer`（`InnerAudioContext` 轮询池 + `onCanplay` 状态机）播放；背景音乐交由 `feed/feed-card.json` 的 `BgMusicUrl` + `BgmConfig` 统一托管。
6. **端侧原生 `Taro.showToast` 为阻塞居中黑色方块**：
   - **应对方案**：在 `shared/api/dy-microapp-bridge.ts` 新增 `subscribeToast` 事件总线，落地页挂载顶部非阻塞三态轻提示胶囊 `<FloatingToast />`（`pointer-events-none`，`z-[80]`），彻底替代系统黑框。

## 2. 排行榜持久化状态与后续演进建议

- **排行榜 MySQL 持久化已落地（`server/sql/002_create_cat_dessert_rank.sql` + `cat-dessert.service.ts`）**：
  - 平台开发环境 MySQL 实例已开通就绪，已新建 `cat_dessert_rank` 表（联合唯一键 `(board, date_key, player_id)` + 排行索引 `(board, date_key, score, updated_at)`），支持装潢总星榜与每日品鉴速通榜的原子 `ON DUPLICATE KEY UPDATE GREATEST(...)` 持久化读写，并内置 MySQL 异常时 30s 退避自动降级至内存态的高可用保护。
  - **发布提示**：`V27`（`V1.0.0`）已先提交首轮审核；本次 MySQL 持久化代码与全套文档同步在最新沙箱版本与 PR 中，待 `V27` 审核出结果（通过或撤回）后即可一键提审上线持久化榜单。
- **后续可选演进**：
  1. 若在开放平台后台为 `tt5a8e2c33c4fe340501` 绑定了目标抖音号并开通「关注抖音号接口」，可直接把 `awemeId` 传入 `followAwemeUserSafe(awemeId)` 实现定向官方关注弹窗；
  2. 如需支持跨设备云端同步玩家存档，可复用同一 MySQL 实例新增 `cat_dessert_save` 表存储紧凑 v2 JSON 快照；
  3. 若后续升级为「个人页作品」，可补充 `post` 场景右侧操作列避让与平台封面制作。
