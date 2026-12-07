# Phase 7：测试验收、交互专项修复与合规检查报告

> 本报告仅记录真实执行与逐图目检结果（CLI 基线：`@open-dy/interest-card-cli@0.1.4`，Node.js `v24.22.3`，平台项目：`card_7716493956443343651_ext`）。

## 1. 游戏核心引擎单元测试（`scripts/test-cat-dessert-core.mjs`）

- **执行命令**：`node scripts/test-cat-dessert-core.mjs` & `node scripts/sync-shared.mjs --check`
- **执行环境**：Node.js `v24.22.3`（已补充 `pathToFileURL` 兼容 Windows 与 Linux/macOS 双平台直跑）
- **结果**：✅ **14 / 14 全部通过**，公共代码同步校验 `OK`

| 用例编号 | 验收场景 | 状态 |
| :---: | --- | :---: |
| 1 | 6×7 初始 42 格棋盘（28 自由 + 10 蛛网 + 4 锁链）与开局两步多米诺连锁破网 | ✅ PASS |
| 2 | 母体伪随机受控保底（5 次未出 C 必出 C1，6 次未出 Lv.2+ 必出主链 Lv.2） | ✅ PASS |
| 3 | 10 秒猫猫踩奶 Fever 满 100% 自动触发与 0 体力点击母体 | ✅ PASS |
| 4 | 离线自然体力回复（防时钟回拨负值 + 保留未满 2 分钟余数毫秒） | ✅ PASS |
| 5 | 防套利回收（每卖 4 件返 +1 体力）与 3 秒反悔撤销 | ✅ PASS |
| 6 | 5 区域 × 3 阶翻新解锁 6 猫、升级双母体 Lv.3、冰箱扩容至 8 格、10/10 赠 S1 | ✅ PASS |
| 7 | 每日同题品鉴单确定性种子菜单与 3 道菜逐道交付计分 | ✅ PASS |
| 8 | 紧凑存档往返（`< 4 KB`）、v1→v2 迁移兼容、损坏兜底与串门快照（`< 1600 B`） | ✅ PASS |
| 9 | Lv.3+ 合成 22% 概率生成幸运泡泡、金币戳破防套利与 20s 过期变铜星糖 | ✅ PASS |
| 10 | 5 单营业连单礼盒与 6 单 VIP 限时双倍星加急单 | ✅ PASS |
| 11 | 北京时间每日三餐体力补给（+15⚡）与 30 分钟循环补给盒（+8⚡） | ✅ PASS |
| 12 | 15 项成就、6 级店长头衔（零小红书文案）、图鉴首发现领奖与红点汇总 | ✅ PASS |
| 13 | 卡面每日试玩配方（+20★ +8⚡）与落地页双通道迎新交接（同日幂等防重领） | ✅ PASS |
| 14 | 防膨胀限制（图鉴 Lv.1–5 与前期成就 = 0⚡）与关注/分享一键回满至 `60/60⚡` | ✅ PASS |

---

## 2. 兴趣卡平台全量校验与 MySQL 建表验证（`interest-card-cli verify --full`）

- **执行命令**：`interest-card-cli verify --full --json`
- **结果**：✅ **All checks passed（`exitCode: 0`，0 Error，0 Warning）**

| 检查阶段 | 检查项 | 结果 |
| --- | --- | :---: |
| 静态校验 | `feed-card` Schema、背景/音乐/主色、`taro-text-css` / `taro-tsc` / `taro-eslint` | ✅ PASS |
| 静态校验 | `opencard-*`（structure / widget-shell / lynx-css / text-css / tsc / eslint） | ✅ PASS |
| 服务端与 SQL | `server-sql` / `server-tsc` / `server-eslint` / `server-lint` | ✅ PASS |
| MySQL 建表迁移 | `001_create_database.sql`（1/1）+ `002_create_cat_dessert_rank.sql`（1/1，`cat_dessert_rank` 建表成功） | ✅ PASS |
| 四端生产构建 | `opencard`、`taro-tt`、`server`、`closed-domain-server` + 前后端路由一致性检测 | ✅ PASS |
| 动态探活 | 4 端口就绪 + `/api/dy_card/data` 探活 `success=true` | ✅ PASS |
| 发布检查与送审 | `V27`（`V1.0.0`）通过 11/11 发布检查并已提交审核（`status: auditing`）；最新 MySQL 持久化版本已就绪待下轮发版同步 | ✅ PASS |

---

## 3. 真实交互专项 Review 与多视口实测记录

### 3.1 专项体验修复验收清单
- **棋盘防卡死与命中校准**：`useFrameScheduler` / `useCanvas2D` `useMemo` 稳定化 + `getCanvasLocalPoint` 区分局部/视口坐标 + `refreshLayout()` 动态重测 + 三处 Canvas 加载/失败重试兜底。
- **非阻塞轻提示胶囊（`FloatingToast`）**：接管全项目 46 处 `showToastSafe`，顶部悬浮透传点击，彻底消除阻塞棋盘与拍立得正中的大黑块系统 Toast（已核验 `ux-toast-board-warn.png` / `ux-toast-photo-info.png` / `ux-toast-photo-auto.png`）。
- **紧凑四列订单与去自动高亮**：3 槽单行订单（双品横排不换行、全量 19 款高阶水彩图集图标）+ 右侧独立「今日品鉴」卡，省出 ~30px 留给棋盘；下掉 `isMatchTarget` 与 5 秒闲置 `hintPair` 保留合成乐趣（已核验 `ux-v2-select-no-hint.png` / `ux-v2-matched-375.png` / `ux-v2-320.png`）。
- **拍立得摆拍与弹窗层级**：3:4 响应式相框首帧秒显、全量已解锁甜品可选（限摆 8 款）、4 种猫咪姿态静态视觉区分、保存前素材就绪守卫、改店名弹窗提升至 `z-[60]` 居中且预留键盘避让（已核验 `ux-photo-pose-ok.png` / `ux-photo-rename.png` / `ux-photo-320-ok.png`）。
- **卡面精简 & 排行榜并发保护**：去除重复文案与错配截断（`ux-card-mismatch-ok.png`）；排行榜加入请求序号防旧响应覆盖、错误态一键重试，并升级为 MySQL 持久化存储（保留内存退避降级）。
- **体力防膨胀 & 关注/分享加满弹窗**：体力上限调至 `60`（开局 `50`），没体力弹窗引导「关注加满（1 次，优先尝试 `followAwemeUser` 并无缝降级）」与「分享加满（每日 3 次）」，满体力防误扣（已核验 `ux-no-energy-modal.png` / `ux-after-follow-refill.png` / `ux-no-energy-after-follow.png`）。

### 3.2 五档视口浏览器实测（全部控制台 0 报错）

| 视口 | 卡面 / 落地页 / 拍照页表现 | 状态 |
| :---: | --- | :---: |
| `320×568` | 紧凑橱窗（`h-20`）自动启用，四列订单、6×7 棋盘与 3:4 拍立得首帧秒显、零溢出零裁切 | ✅ PASS |
| `360×640` | 布局紧凑舒展，全部按钮可点无遮挡 | ✅ PASS |
| `375×812` | 标准基准视口，一镜无滚动，两轮独立盲评 7 维度均分 **4.43 / 5.00**（全项 `≥ 4`） | ✅ PASS |
| `393×852` | 安全区避让准确，棋盘与橱窗比例协调 | ✅ PASS |
| `430×932` | 大屏居中舒适，图片无拉伸变形 | ✅ PASS |

---

## 4. 平台合规审计与真机必测边界

- **合规审计**：零小红书私有 API/文案残留；零外链/禁组件；17 张 CDN 素材均 HTTP 200 且 `< 100 KB`；仓库 `.gitignore` 已屏蔽 `.agents/`/`.claude/`/`.dycard/`，PR 零官方 Skill 残留。
- **以下平台原生能力无法通过浏览器模拟证明，需抖音真机扫码最终验证**：
  1. 跨 AppID 真实信息流卡面点击「领迎新礼进店」跳落地页的奖励交接与幂等；
  2. iOS / Android 真机手指拖拽合成手感、短震动与 6 款短音效实听 + 背景音乐切后台避让；
  3. 拍立得「保存相册」触发系统隐私授权弹窗与拒绝后恢复流程；
  4. 原生 `openType="share"` 好友卡片串门回流、`dataChannel="video"` 拍抖音投稿入口；
  5. 「关注加满」调用 `followAwemeUser` 在已/未绑定抖音号下的真实端侧拉起或降级表现；
  6. 拍照页「改店名」呼出系统输入法软键盘时的顶起与保存按钮可见性。
