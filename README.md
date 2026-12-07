# douyin-projects

纯抖音站内闭环单人项目仓库（详见 [项目企划书.md](./项目企划书.md)）。采用多工程独立隔离 + `shared/` 公共能力按需同步模式，完整适配抖音兴趣卡 CLI 沙箱上传与云端校验机制。

## 项目进度一览

| 编号 | 项目名称 | 工程目录 | 核心玩法 | 当前状态 |
| :---: | --- | --- | --- | --- |
| `01` | 《30秒口红色感挑战》 | [01-lipstick-color-challenge/](./01-lipstick-color-challenge/) | 30 秒高节奏色感辨别 + 每日同题 PK + AI 段位点评 | 已完成迁移与多轮体验精修 |
| `02` | 《猫猫甜品屋》 | [02-cat-dessert-shop/](./02-cat-dessert-shop/) | 卡面 2 步二合迎新 + 落地页 6×7 二合经营 + 6 猫养成 + 3:4 拍立得摆拍 + MySQL 排行榜 | 已完成迁移、8 项交互专项修复、数值防膨胀调优与 MySQL 持久化；`V27`（`V1.0.0`）已提交平台审核中 |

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
│   ├── douyin-platform-capabilities.md    # 抖音兴趣卡能力全景手册
│   ├── interest-card-release-gate.md      # 官方兴趣卡上线前门禁与自查清单
│   ├── migration-plan-color-challenge.md  # 01 迁移计划与交付报告
│   └── playbook/                          # 跨项目可复用实战手册（01~08，含真实踩坑复盘与模板清单）
├── 项目企划书.md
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
node scripts/test-cat-dessert-core.mjs
```

### 2. 新建并拉取下一张兴趣卡
```bash
interest-card-cli create --blank --json
interest-card-cli pull <projectId> ./03-<card-slug> --json
cd 03-<card-slug>
interest-card-cli rename --name "<卡片中文名称>" --json
```

> **Git 卫生提醒**：根目录 `.gitignore` 已统一忽略 `.dycard/`、`.agents/`、`.claude/`、`.cursor/`、`.trae/`，请勿使用 `git add -f` 将 CLI 自动安装的官方 Skill 或本地绑定目录提交到仓库。
