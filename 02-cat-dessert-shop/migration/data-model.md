# 数据模型、存档 Schema 与跨端状态交接设计

## 1. 游戏存档 Schema（`v2`，单份 < 3 KB）

落地页本地存档 Key 固定为 `cbm_save_v2`，由 `shared/cat-dessert-core/merge-engine.ts` 的 `serializeState()` / `deserializeState()` 统一编解码。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `v` | `2` | 存档版本号（`deserializeState` 自动向下兼容 `v1` 原小红书存档，高版本拒绝加载并安全回退） |
| `ts` / `en` / `enTs` | `number` | 时间戳、当前体力（上限 100，溢流上限 150）、体力回复余数时间戳（防时钟回拨） |
| `star` / `starSum` / `coin` | `number` | 当前装潢星、累计总星数（榜单主指标）、猫猫金币 |
| `gen` | `{ G1, G2 }` | 双母体等级 `lv`、当前充能 `chg`、恢复时间戳 `ts`、副链保底 `pC`、高阶保底 `pH` |
| `board` | `Array<0 \| string \| [string, number]>` | 紧凑 42 格编码（空格 `0`、自由物 `'A1'`、封锁物 `['A2', 1]`） |
| `fridge` / `orders` / `nextOrderId` | array / number | 备餐冰箱（4→6→8 格）、3 槽活跃订单、自增订单 ID |
| `daily` | `{ dateKey, steps, done, delivered, score }` | 北京时间每日同题品鉴单进度与效率分 |
| `areas` / `cats` | `number[5]` / `{ unlocked, petCd }` | 5 大区域翻新阶 `[0..2]`、6 只猫咪解锁列表与 15 分钟摸猫冷却 |
| `dex` / `dexCl` / `achCl` | `string[]` | 已解锁图鉴、已领奖图鉴、已领奖成就 |
| `wb` / `fv` / `os` / `md` / `mc` / `sn` | number / string[] | 破网计数、Fever 次数、5 单连单计数、每日三餐与 30 分钟补给状态 |
| `photo` | `{ filter, cats, desserts, stickers }` | 3:4 拍立得摆拍状态 |
| `hcd` | `string` *(v2 新增)* | 已领取卡面热身迎新礼的北京时间日期 Key（每日幂等防重领） |

### 损坏兜底与迁移规则
1. **v1 → v2 无损升级**：缺少 `hcd` 字段自动补 `""`，保留全部棋盘、星星、猫咪、装修与图鉴数据。
2. **字段边界校验**：所有数值校验 `Number.isFinite` 并钳位至合法区间；非法物品 ID 自动过滤；`areas` 强制长度为 5；`cats.unlocked` 至少保底 `[1]`；`dex` 至少保底 `['A1']`。
3. **异常恢复**：JSON 解析失败或非对象时，记录 `console.error` 并安全回退 `createInitialState(now)`，绝不导致白屏卡死。

## 2. 兴趣卡 CardDataModel（`opencard/card-data/types.ts` SSOT）

`ALL /api/dy_card/data` 一次下发完整两态视图（严禁为点击后结果新建第二个 GET 接口）：

```ts
export interface CardData {
  contractVersion: '1.0.0';
  displayMode: 'initial' | 'result';
  views: {
    initial: CardInitialViewPayload; // 今日主题、值班猫信息、4 格初始烘焙盘、2 步合并剧本与猫咪台词
    result: CardResultViewPayload;   // 招牌甜品大图信息、迎新礼明细(+20★/+15⚡)、结果文案、进店按钮文案
  };
  meta?: {
    dateKey: string;
    source: 'server' | 'fallback';
  };
}
```

## 3. 卡面 → 落地页双通道状态交接

为确保无论用户点击**卡内「进店领礼开业」按钮**还是**宿主底部主 CTA「开业做甜品」**都能无缝带入卡面热身成果，采用双通道交接：

| 通道 | 写入时机 | 读取与幂等消费 |
| --- | --- | --- |
| **通道 1：跳转 `path` query** | 卡内调用 `navigateToMiniProgram(taro, { path: 'pages/index/index?handoff=1&date=...&item=...&steps=...' })` | 落地页 `useLoad(query)` 优先解析并校验合法 `itemId` 与 `steps` |
| **通道 2：本地 `Storage`** | 卡面每次完成第 1 步 / 第 2 步合成时，即时通过 `taro.setStorageSync('cbm_card_handoff_v1', ...)` 落盘 | 当用户点击宿主底栏主按钮进入（无自定义 query）时，落地页自动读取 `cbm_card_handoff_v1` 并检查是否为当日有效记录 |

落地页调用纯引擎 `applyCardHandoffBonus(state, handoff, now)`：
- 校验 `state.handoffClaimedDay !== handoff.dateKey`（同日只兑现一次，绝不刷奖励）；
- 发放 `+20★ +15⚡`（1 步热身发 `+8★ +8⚡`），并将卡面合出的招牌甜品放入棋盘中下部空闲格（`idxOf(4, 2)` 附近），**绝不破坏开局 `R3C2 + R3C3` 双面团多米诺破网布局**。

## 4. 服务端开放域接口契约（`server/src/cat-dessert/`）

| 路由 | 方法 | 用途 | 降级兜底 |
| --- | :---: | --- | --- |
| `/api/dy_card/data` | `ALL` | 返回 `{ success: true, data: JSON.stringify(CardData) }` 全态卡面数据 | 确定性按北京时间当日种子生成，零外网依赖 |
| `/api/cat-dessert/rank/submit` | `POST` | 上报总装潢星 (`board: 1`) 或今日品鉴速通分 (`board: 2`) | 服务端轻量内存榜 + 超时自动降级本地历史记录 |
| `/api/cat-dessert/rank/list` | `GET` | 查询星数榜 / 今日品鉴榜前 20 名及我的排名 | 内置 8 位猫咖 NPC 店长基准分 + 实时融合玩家成绩 |
