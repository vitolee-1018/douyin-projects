# 02. 技术架构与工程实践

> **核心主题**：让轻互动小游戏“逻辑可独立单测、跨端可共享、弱网不崩、多人/多项目可复用”的工程架构标准。  
> **范围标注**：主体为 `[通用经验]`；涉及抖音云托管或单卡目录打包限制处显式标注 `[平台特有 · 抖音兴趣卡/小程序]`。

---

## 1. 适用场景

- 搭建一个新小游戏的前端、服务端与共享核心目录骨架。
- 在 Monorepo 中管理多个小游戏项目，同时满足“每个项目可独立构建/上传”的部署约束。
- 设计计时、状态机、本地存储、音效池、网络请求与 AI 网关调用等高故障率基础设施。
- 进行上线前架构评审、安全审计与性能排查。

---

## 2. 核心原则

1. **核心游戏引擎零宿主依赖 `[通用经验][已验证实践]`**：玩法规则、随机种子、关卡生成、计分判定、段位评定全部写成纯 TypeScript 模块，严禁引用 `window`、`document`、React、Taro 或平台 SDK。它必须能在浏览器、小程序、服务端和纯 Node CLI 中一字不改地运行。
2. **严格单向数据流（Engine → Controller → View）`[通用经验][已验证实践]`**：UI 组件只订阅只读状态快照并触发意图回调；所有计时器、音效、震动、存储、异步请求和生命周期收敛在单一 Controller Hook 中，严禁在渲染层散落 `setTimeout` 和状态竞争逻辑。
3. **平台能力全部收口至 Adapter 层 `[通用经验][已验证实践]`**：业务代码不直接裸调平台 API（存储、震动、音频、转发、网络），统一通过薄封装的 Bridge / Service 层调用，内置异常捕获与静默降级。
4. **单一数据源（SSOT）与自动漂移校验 `[通用经验][已验证实践]`**：任何跨端（卡面/落地页/服务端）共享的数据模型、配置字典或枚举白名单，必须只有一份权威源文件，通过脚本同步与 `--check` 校验，禁止在多处手写硬编码拷贝。
5. **服务端不信任客户端、内存必有上界 `[通用经验][已验证实践]`**：所有提交分数、排名、AI Prompt 事实均须在服务端按理论上限和白名单字典重建校验；所有内存缓存与限流桶必须强制设置容量上限与淘汰策略。
6. **弱网与外部依赖绝不阻塞主玩法 `[通用经验][已验证实践]`**：排行榜、战绩上报、AI 点评全部采用“异步触发 + 明确超时 + 静态兜底 + 请求序列号防过期覆盖”设计，离线状态依然 100% 可玩。

---

## 3. 推荐做法

### 3.1 前端四层清晰分层架构 `[通用经验][已验证实践]`
```text
src/
├── core/          # [纯逻辑引擎层] 零 DOM/零 SDK，由 shared/ 同步而来（类型、配置、算法、状态规则）
├── lib/           # [基础设施与平台桥接层] 平台能力适配（存储/音频/震动）、Canvas 2D Hook、纯绘制函数
├── services/      # [网络通信层] 统一超时、返回结构校验、失败返回 null 静默降级
├── hooks/         # [业务控制器层] 单一 Controller Hook，统一管理游戏阶段、计时循环、生命周期与副作用
├── components/    # [无状态/轻状态子视图] 弹层、安全区占位、独立卡片
└── pages/         # [页面装配层] 组合快照渲染与事件分发，不直接操作定时器或裸调平台 SDK
```

### 3.2 多项目共享代码的显式同步模式 `[平台特有 · 抖音兴趣卡/小程序][已验证实践]`
当平台 CLI 只打包上传单个子项目目录（无法直接 `import '../../shared'`）时：
- **权威源放在根目录 `shared/`**（如 `shared/api/`、`shared/<game>-core/`、`shared/assets/`）。
- **声明式清单驱动同步**：在 `shared/assets/manifest.json` 列出允许同步的资产，由根目录 `scripts/sync-shared.mjs` 执行复制，并自动为代码文件注入 `AUTO-SYNCED FROM shared/... — DO NOT EDIT DIRECTLY` 警示头。
- **内置安全与一致性护栏**：
  - 路径穿越保护（校验所有目标路径必须严格位于项目根目录内）；
  - 额外校验项目内跨子端契约文件（如卡面 `card-data/types.ts` 与服务端 `card-data.types.ts`）是否漂移；
  - 提供 `--check` 干跑模式，作为发版前门禁与 CI 必过项。

### 3.3 高可靠状态管理与竞态防护 `[通用经验][已验证实践]`
1. **单局计时统一基准时钟**：计时器与动画循环统一使用 `Date.now()` 计算经过时间，严禁混用 `requestAnimationFrame` 高精度时间戳与 `setTimeout` 降级时间戳；切后台（`Hide`）时取消待执行帧并记录暂停时间戳，切回前台（`Show`）时等额补偿暂停耗时（保证幂等，防止重复触发 `Hide`/`Show` 导致时间错乱）。
2. **异步请求序列号（Sequence Guard）**：对局结束上报成绩或拉取 AI 点评时，递增 `requestSeqRef`；若玩家在接口返回前已经点击“再来一局”，旧请求回来时比对序列号直接丢弃，杜绝上一局战报污染新一局画面。
3. **终局结算幂等锁**：`finishRun()` 使用 `finishedRef` 守卫，防止倒计时归零与最后一次点击扣时同时触发双次结算、双次上报和双次播放结束音效。
4. **高频回调防抖/锁点击**：每题判定后立即进入短暂反馈锁定期，防止连点造成跨题误判。

### 3.4 性能与资源生命周期治理 `[通用经验][已验证实践]`
1. **音频池化与安全销毁**：高频音效（点击、命中）使用容量为 2 的轮询实例池避免打断拖尾，低频音效使用容量为 1 的实例；首次按需创建（不在首页首屏初始化），组件卸载时先逐一 `off*` 解绑监听再 `stop()` + `destroy()`。
2. **Canvas 按需创建与低帧率节流**：展示型/微动效型 Canvas 无需跑满 60 FPS，可按 30 FPS（33ms 间隔）节流重绘；切后台或离开对应页面阶段立即停止调度并释放节点引用。
3. **非首屏模块懒加载/延迟初始化**：图鉴大图、排行榜拉取、AI 点评等仅在用户进入对应视图时触发。
4. **零依赖核心逻辑单测**：利用 Node 原生 TypeScript 运行能力（`node --experimental-strip-types` 配合轻量 `node:module` 扩展名解析钩子），无需安装重型测试框架即可在 1 秒内跑完数百道生成题目的难度曲线、边界输入（`NaN`/`Infinity`）与确定性种子一致性断言。

### 3.5 通用服务端工程实践 `[通用经验][已验证实践]`
即便小游戏服务端逻辑很轻，仍须守住 6 条底线：
1. **严格输入校验与理论上限防作弊**：校验数值有限性（`Number.isFinite`）、范围裁剪、事件数组长度上限；根据游戏规则计算理论最高分上限，超过物理极限的异常提交直接拒绝入榜。
2. **限流与内存容量封顶**：使用基于 `openId || clientIp` 的滑动窗口限流（同时限制限流桶 Map 总数量上限并定期清理过期桶）；排行榜 Map 按桶截断 Top N（如 500 条）并限制保留天数（如最近 7 天），防止 OOM。
3. **安全 CORS 与请求体限额**：服务端明确配置 `bodyLimit`（如 256KB）与域名白名单，放行无 `Origin` 的原生小程序请求。
4. **LLM / AI 网关防 Prompt 注入**：**绝对禁止将客户端传入的自由文本（名称、描述、用户自定义字段）直接拼进 LLM Prompt**。客户端只传枚举 ID 与统计数字，服务端用权威字典重新查表构造事实文本，配合超时控制（如 8s）与确定性静态文案兜底。
5. **日志脱敏**：HTTP 中间件仅记录鉴权头是否存在的布尔值（`hasOpenId`、`hasDelegateToken`）与 `logid`，严禁打印 Token、Cookie、完整请求体或底层 SDK 敏感报错堆栈。
6. **统一服务端时钟与归属键**：每日榜 `dateKey` 统一在服务端按固定时区（如北京时间 `UTC+8`）计算，昵称由服务端安全生成，避免客户端篡改系统时间刷榜或注入违规词。

---

## 4. 常见错误及反例

| 反例 | 根因与后果 | 正确做法 |
| :--- | :--- | :--- |
| **跨文件手写重复白名单** `[现存不足与改进建议]` | **仓库真实案例**：内容库从 6 组扩充到 10 组时，前端允许列表改为从配置动态派生，但服务端 `ai-review.service.ts` 里的 `ALLOWED_MODE_LABELS` 仍硬编码旧 6 组，导致新增 4 组模式全部静默回退为默认文案 | 所有白名单、标签映射一律从共享核心 `core/` 配置对象动态派生（`new Set(CONFIG.map(...))`），禁止手写第二份枚举 |
| **把内存存储误当持久数据库** `[现存不足与改进建议]` | 排行榜和统计放在进程内存中，容器重启或扩缩容后数据清零 | 开发初期可用有界内存做骨架，但必须在文档与返回体中显式标记 `storageMode: 'memory'`，正式放量前按平台数据库规范落库 |
| **混用 `rAF` 与 `setTimeout` 时间戳** | `requestAnimationFrame` 回调参数是相对启动毫秒数，而 `setTimeout` 降级传的是 `Date.now()`，混用会导致首帧 `dt` 瞬间暴涨几十亿毫秒，倒计时立刻归零 | 调度回调仅作“节拍触发器”，所有时间差一律用 `Date.now()` 自行计算并做 `Math.max(0, dt)` 夹紧 |
| **组件卸载未递增异步查询代数** | 快速切换页面阶段时，前一次异步 DOM/Canvas 查询回调在组件重建后才返回，把已销毁的旧节点写入当前 Ref | 使用 `queryGenRef`（查询代数计数器），在 `reset` / 卸载时自增，回调内比对代数不匹配立即丢弃 |
| **把未清理的模板死代码留进正式仓库** | 遗留无用的 `empty.png`、未使用中间件或示例文件，增大包体积并误导后续维护者与 AI Agent | 骨架成型后主动做一次死代码与死资源清理，保持目录零冗余 |

---

## 5. 可复用的方法或模板

### 5.1 异步请求与防竞态 Hook 守卫模板 `[通用经验]`
```ts
const seqRef = useRef(0);

const runAsyncTask = useCallback(async (payload: Payload) => {
  const currentSeq = ++seqRef.current;
  setLoading(true);
  const res = await fetchFromServer(payload); // 内部 try/catch，失败返回 null
  if (!mountedRef.current || currentSeq !== seqRef.current) return; // 已卸载或已被新局取代
  setLoading(false);
  setData(res ?? buildStaticFallback(payload));
}, []);
```

### 5.2 动态派生白名单模板（根治硬编码漂移）`[通用经验]`
```ts
// ❌ 禁止：在业务或服务端单独手写
// const ALLOWED_MODES = new Set(['mode_a', 'mode_b']);

// ✅ 推荐：从共享核心配置单一源派生
import { CATEGORY_LIST } from './core';
const ALLOWED_CATEGORY_KEYS = new Set<string>(['all', ...CATEGORY_LIST.map((c) => c.key)]);
const ALLOWED_MODE_LABELS = new Set<string>([
  '标准挑战',
  '今日同题赛',
  ...CATEGORY_LIST.map((c) => `${c.name}专场`),
]);
```

---

## 6. 实际代码或文档参考路径

- 多项目共享显式同步脚本（含路径穿越保护、漂移检查与 `--check` 模式）：[scripts/sync-shared.mjs](../../scripts/sync-shared.mjs)
- 零依赖 Node TS 核心单测脚本：[scripts/test-color-challenge-core.mjs](../../scripts/test-color-challenge-core.mjs)
- 平台桥接层（安全存储、节流震动、音频池化与销毁）：[shared/api/dy-microapp-bridge.ts](../../shared/api/dy-microapp-bridge.ts)
- 统一控制器 Hook（计时、状态机、生命周期与防竞态）：[01-lipstick-color-challenge/src/hooks/use-color-game.ts](../../01-lipstick-color-challenge/src/hooks/use-color-game.ts)
- Canvas 2D 初始化代数守卫与帧调度器：[01-lipstick-color-challenge/src/lib/canvas-game.ts](../../01-lipstick-color-challenge/src/lib/canvas-game.ts)
- 弱网静默降级 API 客户端：[01-lipstick-color-challenge/src/services/color-challenge-api.ts](../../01-lipstick-color-challenge/src/services/color-challenge-api.ts)
- 服务端防刷、有界内存与安全日志：[01-lipstick-color-challenge/server/src/color-challenge/color-challenge.service.ts](../../01-lipstick-color-challenge/server/src/color-challenge/color-challenge.service.ts)、[01-lipstick-color-challenge/server/src/logger.middleware.ts](../../01-lipstick-color-challenge/server/src/logger.middleware.ts)、[01-lipstick-color-challenge/server/src/main.ts](../../01-lipstick-color-challenge/server/src/main.ts)
- 服务端安全 LLM 网关（含待修复的硬编码白名单反例参考 L20-30）：[01-lipstick-color-challenge/server/src/color-challenge/ai-review.service.ts](../../01-lipstick-color-challenge/server/src/color-challenge/ai-review.service.ts)

---

## 7. 适用边界和注意事项

- **单机极简游戏可裁剪服务端**：如果新项目无需跨设备排行榜、统计聚合或托管 LLM，可以只保留前端三层（`core / lib / hooks+pages`），不必为了“架构完整”强行增加服务端接口。
- **同步脚本的扩展边界 `[现存不足与改进建议]`**：当前 `scripts/sync-shared.mjs` 中的目标项目目录列表为显式配置；未来拓展到第 2、第 3 个游戏项目时，建议将同步映射抽象为声明式配置表（`project -> shared modules`），避免每增一个项目就改同步脚本主体逻辑。
- **数据持久化边界 `[现存不足与改进建议]`**：若新项目强依赖跨天留存、资产背包或真实全服榜，必须在立项初期就完成平台数据库引擎确认与建表，而非先用内存版上线。
