# douyin-projects

纯抖音站内闭环单人项目仓库（详见 [项目企划书.md](./项目企划书.md)）。参考多工程独立隔离 + 公共资源按需同步模式设计，适配抖音兴趣卡 CLI 沙箱上传机制。

## 目录结构

```text
douyin-projects/
├── 01-lipstick-color-challenge/ # 兴趣卡 01：《30秒口红色感挑战》（独立 CLI 工程，含 .dycard/）
├── 02-xxx/                      # 后续兴趣卡工程（按 02-、03- 编号平铺）
├── shared/                      # 公共能力与素材中心（统一维护，按需同步到各卡片）
│   ├── api/                     # 抖音官方 API 封装与桥接层（dy-microapp-bridge.ts）
│   ├── color-challenge-core/    # 《30秒口红色感挑战》纯 TS 核心算法与状态机引擎
│   ├── components/              # 跨卡片复用的通用交互/UI 组件
│   └── assets/                  # 公共素材（图标、预合成短音效）及 manifest.json 同步清单
├── scripts/
│   ├── sync-shared.mjs          # 一键将 shared/ 按需同步到各卡片工程（支持 --check）
│   └── test-color-challenge-core.mjs # 玩法核心引擎单元测试与源项目数值对拍脚本
├── docs/
│   ├── douyin-platform-capabilities.md    # 抖音兴趣卡能力全景手册（数据库/AI鉴权/客户端与服务端能力）
│   ├── interest-card-release-gate.md      # 官方兴趣卡上线前门禁与 12 项提交自查清单
│   └── migration-plan-color-challenge.md  # 《30秒口红色感挑战》10 步跨项目迁移计划与完整交付报告
├── 项目企划书.md                # 完整企划与三阶作战排期
└── README.md
```

## 常用工作流

### 1. 同步公共代码与素材
由于 `interest-card-cli push` 只会上传单个卡片目录到平台沙箱，卡片内不能直接跨目录引用 `../shared`。统一在 `shared/` 修改后，在仓库根目录执行：

```bash
# 将 shared/ 中的公共 API、组件与按需声明的素材同步到各卡片工程
node scripts/sync-shared.mjs

# 仅检查是否与 shared/ 保持一致
node scripts/sync-shared.mjs --check
```

### 2. 新建并拉取下一张兴趣卡
```bash
interest-card-cli create --blank --json
interest-card-cli pull <projectId> ./02-<card-slug> --json
cd 02-<card-slug>
interest-card-cli rename --name "<卡片中文名称>" --json
```
