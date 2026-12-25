# 抖音兴趣卡平台能力全景参考手册

> **更新日期**：2026-12-25
> **基线版本**：基于 `@open-dy/interest-card-cli@0.1.22+`（含最新随包官方 Skills：`douyin-interest-card-cli`、`douyin-interest-card-capability`、`douyin-interest-card-generate`、`douyin-interest-card-llm`、`douyin-interest-card-optimize`、`douyin-interest-card-cover`）真实能力与线上提审实测核验。
> **文档定位**：本仓库所有抖音兴趣卡 / 个人页作品项目共用的技术选型、发布协议与平台能力速查基线，避免重复调研。

---

## 1. 抖音兴趣卡全栈架构与个人页作品形态概览

| 构成层 | 工程目录 / 文件 | 运行载体 | 核心职责与约束 |
| :--- | :--- | :--- | :--- |
| **兴趣卡卡面** | `opencard/` + `feed/feed-card.json` + `feed/custom-card-schema.json` | 抖音信息流 OpenLynx 固定 Widget | 轻互动钩子（核心操作 ≤ 3 步、仅离散点击、禁纵向滚动与拖拽）；渲染数据走 `CardDataModel`（`ALL /api/dy_card/data`）；打包配置 `terser` 需保留 `reserved: ['tt']` 防压缩破坏宿主对象 |
| **兴趣卡落地页** | `src/` | 抖音小程序（Taro + React + TailwindCSS） | 承接卡面状态（query + Storage 双保险），承载完整深度互动、Canvas V2 绘图、相册保存、社交转发、AI 互动等 |
| **托管服务端** | `server/`（开放域）<br>`closed-domain-server/`（封闭域） | 抖音云托管 NestJS（`vefaas` 等） | 承载 `ALL /api/dy_card/data`、业务 API（`@Controller('api')`）、数据库持久化、内置 AI 平台网关调用与开放域 OpenAPI |

### 1.1 个人页作品（`cardType: "post"`）升级硬约束（CLI `0.1.22+`）
CLI `0.1.22+` 已支持直接创建或将旧兴趣卡升级为**个人页作品（展示在抖音个人主页作品流）**，须满足以下契约：
1. **路由与部署声明**：`config/card-routing.json` 须补齐 `server_deploy_mode`（如 `"vefaas"`，以 `interest-card-cli status --runtime --json` 返回为准）及 `serverArtifacts: { serverFileEmpty, closedDomainServerFileEmpty }`，否则 `verify --full` 直接阻断。
2. **卡面唯一跳转 CTA**：个人页作品无宿主底部 TabBar，卡面各个状态下**必须存在且仅存在 1 个**调用 `navigateToMiniProgram` 的进落地页入口（并在 `useReady + useDidShow` 后执行一次 `preloadMiniApp`）。
3. **1080×1920 竖版封面与永久绑定**：首次发布个人页作品前须通过 `interest-card-cli cover` 流水线产出并保存 `1080×1920` 竖版封面；一旦作品首次发布绑定成功（`workStatus: "reusable"`），`coverEditable` 将变为 `false`（封面不可再修改，但代码迭代可持续覆写同一作品，切勿在抖音端删除已绑定作品）。

> [!CAUTION]
> **服务域隔离红线**：常规互动/工具/游戏项目应保持在**开放域（`config/card-routing.json` 中 `serviceDomain: "open"`）**，以便自由使用数据库、AI 模型与服务端写入能力。一旦调用访问者抖音私域高敏 OpenAPI（如 `getAIUserProfile`、`getAIUserItemList`、`getUserBasicData`、`getUserInterest` 等 `service_domain: closed` 接口），整张卡片数据须切换至封闭域，且封闭域卡禁止外网调用与写库。

---

## 2. 数据库能力详解

### 2.1 支持的两种平台托管引擎
抖音兴趣卡由平台运行环境变量 `DATABASE_TYPE` 唯一指定数据库引擎（**项目创建后不可切换，亦不可混用两套引擎**）：

| `DATABASE_TYPE` | 平台接口 `db_type` | 官方名称 | 适用写法与部署机制 |
| :--- | :--- | :--- | :--- |
| `mysql` | `rds_mysql` | **抖音云 MySQL（关系型数据库）** | `server/src/lib/db.ts`（`mysql2/promise`）+ `server/sql/` 迁移 SQL；DEV / PROD 均走 SQL 建表与迁移；建议配置连接池 `queueLimit`（如 30）并避免在热接口中执行全表 `SELECT COUNT(*)` |
| `cloud_database` | `dy_cloud` | **抖音云云数据库（文档数据库）** | 使用 collection（集合）与文档；DEV 通过平台工具建集合/索引/权限；PROD 通过项目根目录 `cloud-database/`（`manifest.json`、`collections/`、`indexes/`、`seeds/`）**声明式部署** |

### 2.2 权限模型与开发规范
- 云文档数据库集合级权限可选：`all_read_creator_write`、`only_creator_read_write`、`all_read`、`no_read_write`。
- 每个 collection 最多 20 个索引，查询必须分页（小 `PageSize`），Feed 卡面接口（`ALL /api/dy_card/data`）必须保持轻量有界读取与短期内存缓存。
- **本地 CLI 实操边界**：本地无法读取沙箱 `DATABASE_TYPE` 或直接调用建库工具。确有存库需求时，需通过 `interest-card-cli reply` 交由平台 Agent（或创作者中心网页端）确认当前项目的 `DATABASE_TYPE` 并开通初始化 DEV 数据库资源，再将读写代码与迁移/声明文件落盘。

---

## 3. 内置 AI / 大模型能力详解（API Key 与鉴权机制）

### 3.1 API Key 与鉴权来源
**由抖音开放平台统一提供并托管鉴权，创作者无需自购第三方 API Key，也严禁在代码中硬编码任何 Key 或 Token。**

服务端统一通过模板预装的官方 SDK `@open-dy/ai_coding_sdk/ai_platform_llm` 调用抖音开放平台 AI 网关，鉴权按运行环境自动区分：
- **开发态（`APP_ENV=DEV`）**：请求 `https://open.douyin.com/dy_open_api/ai_platform/llm_gen/...`，由服务端从请求上下文读取平台透传的 `x-dy-delegatetoken` / `delegateToken` 写入请求头 `access-token`。
- **线上态（`APP_ENV!=DEV`）**：SDK 自动切换至云调用内网网关 `http://open-douyin-com.openapi.dyc.ivolces.com/dy_open_api/ai_platform/llm_gen/...`，**由抖音云托管运行时自动完成鉴权注入**。

### 3.2 四类 AI 能力与模型选用规则

| 能力类型 | SDK 方法 | 模型选择规则（CLI 本地模式） | 注意事项 |
| :--- | :--- | :--- | :--- |
| **非流式文本 / 结构化 JSON** | `AIPlatformLLMClient.generate()` | **内置固定兜底模型**：`model_tenant: "all"`、`model_key: "doubao-seed-2.0-lite-260215"` | 须先判 `err_no === 0`，从 `data.Message.Content` 或 `Parts[].Text` 提取正文；建议加超时与静态兜底 |
| **流式文本对话（SSE）** | `AIPlatformLLMClient.streamGenerate()` | 同上兜底模型 | 服务端代理 SSE 必须补 `X-Accel-Buffering: no`，超时设 `120_000ms` |
| **图片生成** | `AIPlatformLLMClient.generateImage()` | **本地不可猜模型**，须在创作者中心网页端输入框 `@ 对应模型` 后由平台下发配置或 `reply` 协同 | 图片地址唯一源为 `response.data.ImageUrls` |
| **视频生成与任务轮询** | `generateVideo()` / `queryVideoTask()` | 同上，须在网页端 `@ 对应模型` | 异步任务，按 `TaskId` 轮询 |

> [!TIP]
> **稳定性铁律**：本地 CLI 无法提前执行模型权限预检脚本；接入兜底文本模型并 `push` 后，须通过 `interest-card-cli logs --errors --json` 与 `browser` 实测确认当前应用具备模型调用权限，且业务层必须做好失败/超时降级，不得阻塞主流程。

---

## 4. 双端客户端能力速查表

### 4.1 兴趣卡卡面（`opencard/` OpenLynx）— 严格闭合白名单
- **允许组件**：`View`、`Text`、`Image`、`Button`、`Canvas`、`Progress`、`Slider`、`Swiper`/`SwiperItem`、`Input`、`Textarea`、`Switch`、`Radio`/`Checkbox`、`Form`、`Label`、`Icon`、`Video`、`ChannelVideo`、`Map`。
- **交互红线**：
  - ✅ 允许离散点击（`onClick`/`onTap`/`onTouchStart`/`onTouchEnd`）及白名单组件自带能力（`Swiper`、`Slider`）。
  - ❌ **禁止**纵向滚动（`ScrollView` / `overflow-y: auto`）、**禁止**业务层 `onTouchMove`/`onDrag*`、**禁止** CSS `@media`、**禁止** `web-view`/`iframe`、**禁止** DOM SVG。
- **API 铁律**：所有实例 API（`request`、`getStorageSync`/`setStorageSync`、`navigateToMiniProgram`、`preloadMiniApp`、`createInnerAudioContext` 等）**必须**通过组件顶层 `useCardTaro((taro) => ...)` 获取，严禁从 root `Taro.xxx` 或全局 `tt` 调用。
- **卡面不支持的常用 API**：`vibrateShort`、`showToast`、`showLoading`、`setKeepScreenOn`、`setClipboardData`、`useLaunch`、`useRouter`、页面路由（`navigateTo` 等）。
- **跳落地页强制校验**：凡在 `opencard/src/pages` 调用 SDK `navigateToMiniProgram(taro, { path })`，**必须**在 `useReady + useDidShow` 后调用一次 `taro.preloadMiniApp({ appList })`，否则 `verify/lint` 直接阻塞。

### 4.2 兴趣卡落地页（`src/` Taro + React + TailwindCSS）— 完整小程序能力
- **存储与状态**：`Taro.getStorageSync` / `setStorageSync`、`useLoad(query)` 承接卡面传参。
- **感官反馈**：`Taro.vibrateShort` / `vibrateLong`、`Taro.setKeepScreenOn`、`Taro.createInnerAudioContext`（⚠️ 不保障浏览器 Web Audio `AudioContext` 波形合成）、`Taro.showToast`。
- **图形与海报保存**：`Canvas type="2d"` + 模板内置 `useCanvas2D` & `useFrameScheduler`（`src/lib/canvas-game.ts`）+ 官方 Flow **`microapp-canvas-save-image`**（`getFileSystemManager` + `saveImageToPhotosAlbum` + 隐私授权处理）。
- **社交、剪贴板与生态**：`Taro.setClipboardData` / `getClipboardData`、`Taro.showShareMenu`（分享好友 + 拍抖音）、`useShareAppMessage`、`tt.followAwemeUser` / `checkFollowAwemeState`、`Button openType="navigateToVideoView"`。
- **视觉与相机**：`chooseImage`、`compressImage`、`createCameraContext`、`createEffectCameraStream`（特效相机流绘制到 Canvas V2）、多模态识图 Flow `microapp-image-recognition`。
- **复访、实时通信与商业化**：`tt.connectSocket`（WebSocket）、`createEventSource`（SSE）、`getSidebarActivity` / `navigateToScene`（侧边栏复访）、`addCalendarEvent`（日历提醒）、`requestSubscribeMessage`（订阅消息）、`createRewardedVideoAd`（激励视频广告，注意首版严守非营销红线）。
- **样式红线**：优先使用标准 TailwindCSS 类名，**禁止**固定 `px` 的 Tailwind 任意值（如 `w-[340px]`、`text-[14px]`）；顶部胶囊避让直接复用模板 `CustomNavSpace`；避免因无用包装库引入导致 `app-origin.ttss` 体积暴涨。

---

## 5. 服务端开放域 OpenAPI 常用能力速查

通过 `@open-dy/ai_coding_sdk/openapi` 在 `server/` 调用（开放域即可使用）：
- **内容安全（UGC / 自定义文案必备）**：`censorText`（文字检测）、`censorImage`（图片检测）
- **抖音内容检索**：`searchVideo`（视频搜索）、`searchExperience`（图文搜索）、`searchGeneral`（综合搜索）、`searchMusic`（音乐垂搜）、`searchVision`（图搜）、`getHotList`（抖音榜单）
- **任务与互动**：`createActivity` / `modifyActivity` / `queryActivityInfo` / `queryActivityUserCompletionStatus`、`checkFans`（检查是否关注某用户）

---

## 6. 资源体积、资产托管与冷启动性能基线

1. **单图与音频外置红线**：
   - 除平台生成的 `CardBackgroundUrl` 与作品封面外，业务单图严控 **< 100 KB**，按实际展示像素裁剪；
   - **严禁将短音效 WAV 或大图以 Base64 内联进 JS/CSS**：使用 `interest-card-cli transfer-file`（或转码轻量 MP3 后）上传至平台官方 CDN（`lf-aihub.douyinpic.com` 等允许域名）；
   - `feed/feed-card.json` 中的 `BgMusicUrl` 应压缩至 **< 400 KB**（推荐单声道 48–64kbps MP3），避免首开下载数 MB 背景音抢占带宽。
2. **首包依赖极简化**：严禁在落地页整包引入重型图标库（如 `@open-dy/lucide-taro` 全量图标）或未使用的大而全 UI 包装库；优先原生 `<View>` / `<Text>` / 轻量 Canvas 绘制，可令 `vendors.js` 缩减 80%–90%。
3. **首屏零非必要工作与渲染隔离**：
   - 首屏禁止同步大矩阵预计算（改用按需惰性缓存）及人工透明淡入延迟（`opacity: 0` 240ms+）；
   - 倒计时/高频动效拆至 `React.memo` 叶子组件，避免根组件每秒整树重渲染；次级弹窗采用条件挂载；
   - 多 Canvas 页面按画布拆分资源加载（绝不让次要 Canvas 重复解码全套贴图），Canvas 静态底图使用离屏缓存，禁用高频 `shadowBlur` 并限制 DPR ≤ 2；
   - 避免在组件渲染体内 `useRef(Taro.getStorageSync(...))` 每次渲染同步读盘，统一用 `useRef(null)` 惰性读取。
4. **首屏预取数据优先消费**：卡面在 `useLoad` 中收到宿主注入的 `stateData` / `userInitialData` 时应**立即同步消费**，不等待 `taroRef` 就绪或硬等固定定时器；仅当宿主未注入时才回退请求 `ALL /api/dy_card/data`。
5. **背景图四步红线（`card-background.md`）**：严禁本地直接生成 9:16 竖图或手动拼接底部纯色；本地只出 1 张无文字、无水印的 **16:9 横图**（放 `upload-assets/` → `push`），再 `reply` 交由平台 Agent 执行取主色 + 拼 9:16 算色遮罩 + 上传，最后原样回写 `CardBackgroundUrl` 与 `PrimaryColor` 并删掉 `upload-assets/`。

---

## 7. 本地 CLI（`0.1.22+`）vs 创作者中心网页端能力分工

| 工作项 | 本地 CLI（`interest-card-cli@0.1.22+`） | 需 `reply` 交平台 Agent 或回网页端 |
| :--- | :--- | :--- |
| **编码、同步、依赖与资产外置** | `create --blank`、`pull`、`push`、`sync`、`deps add`、`dev restart`、`logs`、`transfer-file`（上传音视频/图片至平台 CDN）、`skills install` | — |
| **静态/运行时校验与预检** | `verify --full`、`precheck`（云端发布预检，24h 有效回执）、`browser open/shot/act/snap`、`preview`（单卡真机预览） | 模式 2「视频流沉浸预览」需去网页端扫码 |
| **个人页作品封面与发布** | **`cover anchor / outpaint-guide / inspect-candidate / save`**（1080×1920 竖版封面全链路）、`publish config / check / submit`（首次个人页作品发布生成浏览器确认链接，后续迭代支持 CLI 直接提审）、`review status / withdraw` | 首次发布个人页作品须用户在浏览器打开确认页点击一次确认；删除/管理主页作品须在抖音端完成 |
| **运营数据查询** | `data metrics`（支持按日期与 `--metrics` 分批拉取曝光、互动率、CTR、2s 划走率、落地停留、收藏/分享/差评率；单次建议 ≤ 4 个指标防 30s 超时） | — |
| **基础资料、背景图与基础设施** | `publish config` 保存名称与简介；本地可出 200×200+ 图标与 16:9 原始横图 | 图标上传、`searchAlias`/`searchTag`、16:9→9:16 背景图算色延展、首次开通数据库确认 `DATABASE_TYPE`、图片/视频 AI 模型 `@ 指定` 需平台/网页端完成 |
