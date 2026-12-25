# 03. 平台适配与平台约束

> **核心主题**：将“普通 Web/H5 思维”切换到“宿主容器 / 小程序 / 信息流兴趣卡”的工程适配规范与硬约束清单。  
> **范围标注**：本文绝大多数具体 API、组件白名单与 CLI 规范属于 **`[平台特有 · 抖音兴趣卡/小程序]`**，通用跨端思维处标为 **`[通用经验]`**。切勿将平台特定红线误当成其他端（纯 H5 / 原生 App / 微信小游戏）的通用规则。

---

## 1. 适用场景

- 首次把 Web / React / Canvas 经验迁移到小程序或信息流兴趣卡（OpenCard / OpenLynx）容器。
- 处理双端（卡面 ↔ 落地页）生命周期差异、数据交接、音频首播、Canvas V2 挂载与安全区避让。
- 排查“本地没报错、沙箱或真机行为异常/审核不通过”的端侧兼容问题。
- 执行本地 CLI 到云端沙箱的推送、自动化检查、截图验收与提审发布。

---

## 2. 核心原则

1. **先查平台能力文档，绝不凭 Web 经验猜测 `[通用经验][已验证实践]`**：浏览器中习以为常的 `document.querySelector`、`window.AudioContext`、`Path2D`、CSS `:active`、`@media`、滚动容器在受限容器中可能完全不存在或行为迥异。
2. **绝不为不存在的运行态写“H5 兜底分支” `[平台特有 · 抖音兴趣卡/小程序][已验证实践]`**：工程目标运行态若是抖音小程序/兴趣卡，禁止在业务代码中编写 `document.getElementById` 或 `window.localStorage` 分支——它们不仅污染逻辑，还容易触发平台静态 lint 拦截。
3. **宿主优先于业务：尊重容器安全区、原生按钮与预取数据 `[平台特有 · 抖音兴趣卡/小程序][已验证实践]`**：卡面与落地页都运行在宿主容器壳内，必须避开状态栏与右上角胶囊、优先消费宿主预取数据、不重复绘制宿主已有的标题与底部主按钮。
4. **生命周期严格闭环：有注册必有注销，有启动必有暂停 `[通用经验][已验证实践]`**：所有定时器、帧循环、音频实例、异步查询必须在切后台（`Hide`）暂停、在组件卸载（`Unload` / cleanup）彻底释放。
5. **所有增强型能力必须可降级 `[通用经验][已验证实践]`**：震动、音效、剪贴板、转发、云端 AI 均按“有则增强、无或失败则静默回退”封装，不得让非关键能力异常拖垮主界面。

---

## 3. 推荐做法

### 3.1 从 Web 切换到小程序/信息流卡的 7 个关键认知转换 `[平台特有 · 抖音兴趣卡/小程序][已验证实践]`

| 能力域 | 常见 Web 习惯（易踩坑） | 平台正确做法 |
| :--- | :--- | :--- |
| **点击按压态** | 仅靠 CSS `:active` | 小程序 `<View>` 必须优先配合原生 `hoverClass` + `hoverStartTime={15}` + `hoverStayTime={70}`，CSS `:active` 仅作辅助 |
| **Canvas 获取与缩放** | `document.querySelector` + `new Path2D()` | `<Canvas type="2d" id="..." />` 经 `Taro.createSelectorQuery().select('#id').fields({ node: true, size: true })` + `.boundingClientRect()` 异步获取；显式按 `dpr = Math.min(pixelRatio, 3)` 设置 `canvas.width/height` 并执行 `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`；用普通路径 API 替代 `Path2D` |
| **音频播放** | `new AudioContext()` 波形合成，或创建后立即 `.play()` | 预置 16-bit PCM WAV/MP3 短音效；调用 `setInnerAudioOption({ obeyMuteSwitch: false })`；首次未 `onCanplay` 时只置 `pendingPlay = true`，等 `onCanplay` 回调真正触发 `play()`，防止未解码首播被静默吞掉 |
| **容器 API 调用** | 在卡面直接调用全局 `Taro.xxx` 或 `tt.xxx` | OpenCard（OpenLynx）内**严禁**裸调 root `Taro` 或 `tt`，全部经组件顶层 `useCardTaro((taro) => ...)` 获取实例 |
| **响应式与排版** | CSS `@media`、`w-[340px]` 固定像素任意值 | OpenCard 严禁 `@media`、严禁纵向滚动与拖拽 move 手势；落地页优先标准 TailwindCSS 类，避免固定 `px` 任意值，善用 `flex` 与相对高度 |
| **宿主顶部避让** | 写死 `padding-top: 44px` | 复用 `useCustomNavLayout` / `CustomNavSpace` 在 `useReady` 和 `useDidShow` 动态测量状态栏与胶囊高度 |
| **宿主标题与按钮** | 在页面内再写一遍卡片名，或在按钮数量上随意增删 | 传统卡面不重复宿主已渲染的顶部标题与底部主按钮；**个人页作品（`cardType: "post"`）**无底部 TabBar，所有业务态内必须严格保持**精确 1 个**进落地页 `navigateToMiniProgram` 按钮，且给胶囊/按钮加 `box-sizing: border-box; max-width: 100%` 防窄屏溢出 |

### 3.2 生命周期与首屏数据加载协调 `[平台特有 · 抖音兴趣卡/小程序][已验证实践]`
1. **卡面（OpenCard）预取数据零延迟消费**：
   - 首屏优先消费宿主注入的 `stateData` → `userInitialData`，两者皆空时才回退请求 `ALL /api/dy_card/data`。
   - **关键优化**：在 `useLoad` 收到宿主预取数据时应**立即同步写入状态渲染**，不要等待 `taroRef` 就绪，也不要人为阻塞首屏。仅当 `useLoad` 与 `useReady` 均未拿到预取数据时，再通过一次性防重复标记（`didInitRef`）触发轻量回退请求，避免空等 120ms 拖慢首屏出现时机。
2. **卡面跳落地页预加载强制规范**：
   - 若卡面代码中存在跳转落地页逻辑，必须在 `useReady` 与 `useDidShow` 均完成之后执行一次 `taro.preloadMiniApp(...)`，并在卸载前做好幂等标记（只触发一次）。
3. **落地页条件渲染 Canvas 的生命周期**：
   - 条件挂载的 `<Canvas>` 使用 `autoInit: false`；进入对应视图阶段时再调用 `initCanvas()`，离开阶段或卸载时调用 `resetCanvas()`，并用 `queryGenRef`（查询代数）丢弃过期的 `SelectorQuery` 回调。
4. **落地页切后台与切前台（`useDidHide` / `useDidShow`）**：
   - `useDidHide`：立即取消一切待执行帧（保证后台 0 pending frame）、暂停计时器并记录 `hiddenAt`。
   - `useDidShow`：仅在 `hiddenAt !== null` 时补偿一次暂停时长并清空 `hiddenAt`（防止多次 `Show` 重复加时），再恢复帧调度与导航栏测量。

### 3.3 双端状态交接规范（卡面 → 落地页）`[平台特有 · 抖音兴趣卡/小程序][已验证实践]`
- **双通道交接**：落地页 `useLoad(query)` 解析路由参数（如 `mode`、`pkSeed`、`pkTarget`、`family`），同时读取约定键名的本地 Storage 承接卡面热身进度（附带 `dateKey` 或时间戳防隔日脏数据生效）。
- **每步落盘**：卡面热身每完成一步即更新 Storage，确保玩家无论在热身中途还是热身结束后跳转落地页，都能无缝继承状态。

### 3.4 视口、短槽位与包体资源红线 `[平台特有 · 抖音兴趣卡/小程序][已验证实践]`
- **OpenCard 短槽位与窄屏防溢出**：必须同时在 **343×436（标准槽）** 与 **300px 极短槽高** 下 0 溢出、0 裁边、指尖热区 ≥ 44px；文案单行截断，所有胶囊/副提示条须加 `box-sizing: border-box; max-width: 100%` 并限制字数，避免触发“按钮文字截断/溢出”审核驳回。
- **单图、音频与依赖体积预算**：
  - 除平台生成的 9:16 背景图与作品封面外，工程内单张图片严控 **< 100 KB**；
  - 禁止将大图或 WAV 短音效以 Base64 内联进 JS/CSS；短音效统一转码轻量化 MP3 并通过 `transfer-file` 上传至平台 CDN；
  - 严禁在落地页引入整包图标库或未使用的大型 UI 封装库，优先使用轻量原生节点或 Canvas，保持 `vendors.js` 与样式表极简；
  - 卡片图标需 ≥ 200×200px 清晰方图；
  - `feed/feed-card.json` 中的 `BgMusicUrl` 为 Schema 必填合法 HTTPS 链接，建议压至 **< 400 KB**（单声道 48–64kbps MP3），避免首开下载数 MB 音频阻塞网络。
- **背景图四步合规流**：本地仅产出 1 张无文字、无水印的 **16:9 横图** → 上传临时目录交平台 Agent 自动取主色、延展 9:16 算色遮罩并上传 CDN → 回填 `CardBackgroundUrl` 与 `PrimaryColor` → 删除本地临时目录。
- **服务域与个人页部署红线**：常规互动小游戏保持在 **开放域（`serviceDomain: "open"`）**；发布个人页作品（`cardType: "post"`）须在 `config/card-routing.json` 配齐 `server_deploy_mode` 与 `serverArtifacts`，且 `opencard/config/index.ts` 的 `terser` 需保留 `reserved: ['tt']`。

### 3.5 CLI 校验、封面、预检与发布闭环（`0.1.22+`）`[平台特有 · 抖音兴趣卡/小程序][已验证实践]`
推荐把以下固定顺序固化为每次版本交付的铁律：
1. **开工先查 CLI 版本**：确认 `@open-dy/interest-card-cli` 为最新版，避免使用过时校验规则。
2. **本地逻辑与同步自检**：运行核心引擎单测 + `node scripts/sync-shared.mjs --check`。
3. **推送、全量校验与云端预检**：`interest-card-cli push` → `interest-card-cli verify --full` → `interest-card-cli precheck --json`（产出 24h 有效预检回执；若遇 `CARD_PRECHECK_DIRTY_SANDBOX` 锁文件变动，再 `push` 一次后重试）。
4. **个人页作品封面（首次绑定前）**：通过 `interest-card-cli cover anchor / outpaint-guide / inspect-candidate / save` 完成 1080×1920 竖版封面制作，并肉眼复核网格图 `_grid.png` 确认无乱码文字与安全区压边。
5. **沙箱浏览器实测与真机扫码**：`interest-card-cli browser open` → `shot` / `act` 验证首屏、操作态、结果页、短槽位无报错且视觉达标，结束关闭会话；核对 `logs --errors --json` 为空，并走 `preview` 真机实测。
6. **串行提审与分批看数**：`publish check --json` 通过后执行 `publish submit --json`（多张卡提审须**严格串行**，避免并发轮询触发 `confirm/poll` 429 限流）；上线后通过 `data metrics --metrics a,b,c,d` 分批拉取 3–4 个指标跟踪漏斗。

---

## 4. 常见错误及反例

| 反例 | 现象 | 正确做法 |
| :--- | :--- | :--- |
| **用 8-bit unsigned WAV 做短音效** | 桌面浏览器能播，部分移动端原生音频解码器首尾爆破音（DC pop）或直接解码失败 | 统一导出标准 **16-bit PCM WAV**（带 3~5ms 淡入淡出包络）或轻量 MP3 |
| **音频创建后未等 `onCanplay` 直接 `.play()`** | 用户第一次点击完全没声音，第二次才开始响 | 首播前检查 `slot.ready`，未就绪置 `pendingPlay = true`，在 `onCanplay` 回调内触发真实首播 |
| **Canvas 漏设 DPR 或用 `scale()` 累积放大** | 高分屏模糊发虚，或反复重绘后图形越画越大飞出画布 | 每次重绘/尺寸更新用 `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` 重置变换矩阵而非累乘 `ctx.scale()` |
| **在 `opencard/` 使用 `ScrollView` / `overflow-y: auto` / `@media`** | 触发平台静态检查失败或与抖音信息流上下滑手势冲突 | 卡面采用单屏固定无滚动布局，靠精简层级与弹性高度适配 |
| **在 `feed-card.json` 留空 `BgMusicUrl` 或写超长 CTA** | `validate-feed-card` / `publish check` 阻断提审 | 标题 ≤ 10 字，CTA ≤ 6 字（禁“继续”等模糊词），`BgMusicUrl` 填合规 HTTPS 音频地址 |
| **把 `.dycard/` 误认为已入 Git** `[现存不足与改进建议]` | 换机器或新 Codespace 后执行 `push`/`verify` 直接报错找不到项目绑定 | `.dycard/` 含环境关联信息不入库，新环境先执行一次 `interest-card-cli pull` 重新关联云端项目 |

---

## 5. 可复用的方法或模板

### 5.1 平台能力适配检查矩阵（接入新能力前先填表）`[通用经验]`
```text
能力名称：[例如：音频播放 / Canvas 2D / 本地存储 / 社交转发 / 云端 AI]
1. 当前端是否官方支持？（查平台能力手册，注明最低基础库或容器限制）
2. 是否需要异步就绪监听？（如 onCanplay / SelectorQuery / useLoad）
3. 失败/拒绝权限/超时后的静默降级方案是什么？
4. 切后台（Hide）与卸载（Unload）时分别清理哪些句柄？
5. 是否已收口到 lib/ 或 services/ 适配器，业务层零裸调？
```

---

## 6. 实际代码或文档参考路径

- 抖音兴趣卡全栈平台能力速查手册：[docs/douyin-platform-capabilities.md](../douyin-platform-capabilities.md)
- 抖音兴趣卡发布门禁清单：[docs/interest-card-release-gate.md](../interest-card-release-gate.md)
- 平台桥接层（Storage / 节流震动 / `MiniappAudioPlayer` `onCanplay` 与 `off*` 销毁）：[shared/api/dy-microapp-bridge.ts](../../shared/api/dy-microapp-bridge.ts)
- Canvas 2D V2 封装与帧调度器：[01-lipstick-color-challenge/src/lib/canvas-game.ts](../../01-lipstick-color-challenge/src/lib/canvas-game.ts)
- 动态导航栏避让 Hook 与组件：[01-lipstick-color-challenge/src/hooks/use-custom-nav-layout.ts](../../01-lipstick-color-challenge/src/hooks/use-custom-nav-layout.ts)、[01-lipstick-color-challenge/src/components/custom-nav-space.tsx](../../01-lipstick-color-challenge/src/components/custom-nav-space.tsx)
- 卡面 `useLoad` + `useCardTaro` 120ms 防抢跑协调实现：[01-lipstick-color-challenge/opencard/src/pages/index/index.tsx](../../01-lipstick-color-challenge/opencard/src/pages/index/index.tsx)

---

## 7. 适用边界和注意事项

- **跨平台迁移提示**：若未来转向微信小游戏、Web H5 或 Cocos/Unity 小游戏，需替换第 3 节中的抖音专属机制（`useCardTaro`、`preloadMiniApp`、`CustomNavSpace`、`feed-card.json`、`interest-card-cli`），但“核心引擎解耦、查询代数防竞态、音频 `onCanplay` 状态机、后台零挂起帧”等底层工程模式依然可直接沿用。
- **本地无 `node_modules` 环境边界 `[现存不足与改进建议]`**：当本地开发容器未安装全量依赖时，TypeScript 编译与 ESLint 检查需依赖云端沙箱 `verify --full`；本地仍应保持核心逻辑零依赖单测可随时秒级运行，减少盲推次数。
- **样式引入 Advisory 提示 `[现存不足与改进建议]`**：在抖音 Taro 落地页模板中，为承载复杂 `@keyframes` 单独引入页面级 `.scss` 会触发一条 `taro-eslint` 建议性 warning（不阻断构建）；若新项目动效极简，优先用原子工具类或内置过渡类以保持 0 warning。
