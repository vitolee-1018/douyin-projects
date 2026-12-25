# douyin-projects

纯抖音站内闭环单人项目仓库（详见 [项目企划书.md](./项目企划书.md)）。采用多工程独立隔离 + `shared/` 公共能力按需同步模式，完整适配抖音兴趣卡 CLI 沙箱上传与云端校验机制。

## 项目进度一览

| 编号 | 项目名称 | 工程目录 | 核心玩法 | 当前状态 |
| :---: | --- | --- | --- | --- |
| `01` | 《30秒口红色感挑战》 | [01-lipstick-color-challenge/](./01-lipstick-color-challenge/) | 30 秒高节奏色感辨别 + 每日同题 PK + AI 段位点评 | 已升级个人页作品（含 1080×1920 封面）并完成全链路冷启动性能优化；`V40` 平台终审中 |
| `02` | 《猫猫甜品屋》 | [02-cat-dessert-shop/](./02-cat-dessert-shop/) | 卡面 2 步二合迎新 + 落地页 6×7 二合经营 + 6 猫养成 + 3:4 拍立得摆拍 + MySQL 排行榜 | 已升级个人页作品（含 1080×1920 封面）并完成全链路冷启动性能优化（`vendors.js` -91%、总包 -53%）；`V38` 平台审核中 |

## 目录结构

```text
douyin-projects/
├── 01-lipstick-color-challenge/ # 兴趣卡 01：《30秒口红色感挑战》（独立 CLI 工程）
├── 02-cat-dessert-shop/         # 兴趣卡 02：《猫猫甜品屋》（独立 CLI 工程，含完整迁移文档 migration/）
├── shared/                      # 公共能力与素材中心（统一维护，按需同步到各卡片）
│   ├── api/                     # 抖音官方 API 桥接层（dy-microapp-bridge.ts，含音频池/轻提示总线/震动/存储）
│   ├── color-challenge-core/    # 《30秒口红色感挑战》纯 TS 核心引擎
│   ├── cat-dessert-core/        # 《猫猫甜品屋》纯 TS 核心引擎（6×7 棋盘/订单/数值/存档/社交回体）
│   ├── components/              # 跨卡片复用的通用交互/UI 组件
│   └── assets/                  # 公共素材及 manifest.json 按需同步清单
├── scripts/
│   ├── sync-shared.mjs          # 一键将 shared/ 按需同步到各卡片工程（支持 --check）
│   ├── test-color-challenge-core.mjs # 01 玩法核心引擎单元测试
│   └── test-cat-dessert-core.mjs     # 02 玩法核心引擎单元测试（14/14 PASS，兼容 Windows/Linux）
├── docs/
│   ├── douyin-platform-capabilities.md    # 抖音兴趣卡能力全景手册（CLI 0.1.22+ 基线）
│   ├── interest-card-release-gate.md      # 官方兴趣卡上线前门禁与自查清单
│   ├── migration-plan-color-challenge.md  # 01 迁移计划与交付报告
│   └── playbook/                          # 跨项目可复用实战手册（01~08，含性能/Swarm/CLI 复盘与模板清单）
├── GUIDELINES.md                # 跨项目通用工程与性能规范底线
├── 项目企划书.md                 # 纯抖音站内闭环商业化与魔性微玩法战略企划书（v2.0）
└── README.md
```

## 常用工作流

### 1. 同步公共代码与跑核心单测
由于 `interest-card-cli push` 只会上传单个卡片目录到平台沙箱，卡片内不能直接跨目录引用 `../shared`。凡修改 `shared/` 后，务必在仓库根目录执行同步与单测：

```bash
# 同步 shared/ 中的公共 API、核心引擎与素材到各卡片工程
node scripts/sync-shared.mjs

# 校验所有工程与 shared/ 保持一致（CI / 提交前必跑）
node scripts/sync-shared.mjs --check

# 运行各项目纯 TS 核心引擎单测
node scripts/test-color-challenge-core.mjs
node scripts/test-cat-dessert-core.mjs
```

### 2. 新建、预检与发布个人页作品（CLI `0.1.22+`）
```bash
# 0. 开工前先检查并升级 CLI 到最新版
npm view @open-dy/interest-card-cli version
npm i -g @open-dy/interest-card-cli@latest

# 1. 新建并拉取空白工程
interest-card-cli create --blank --json
interest-card-cli pull <projectId> ./03-<card-slug> --json
cd 03-<card-slug>
interest-card-cli rename --name "<作品中文名称>" --json

# 2. 推送、全量校验、云端预检与串行发布
interest-card-cli push
interest-card-cli verify --full
interest-card-cli precheck --json
interest-card-cli publish check --json
interest-card-cli publish submit --json
interest-card-cli review status --json

# 3. 分批查询运营数据（单次 3–4 个指标防超时）
interest-card-cli data metrics --start-date YYYY-MM-DD --end-date YYYY-MM-DD --metrics exposure_cnt,interact_rate,click_rate,skip_2s_rate --json
```

> **Git 卫生提醒**：根目录 `.gitignore` 已统一忽略 `.dycard/`、`.artifacts/`、`.agents/`、`.claude/`、`.cursor/`、`.trae/`，请勿使用 `git add -f` 将 CLI 自动安装的官方 Skill、封面中间产物或本地绑定目录提交到仓库。
