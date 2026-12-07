# 《猫猫甜品屋》小红书 → 抖音兴趣卡迁移文档索引

> **原项目**：[`06-cat-dessert-shop`](https://github.com/vitolee-1018/rednote-tools/tree/main/06-cat-dessert-shop)（小红书小工具离线 H5）  
> **目标平台**：抖音兴趣卡平台（OpenCard / OpenLynx 信息流卡面 + Taro/React 落地页 + NestJS 开放域服务端）  
> **平台项目 ID**：`card_7716493956443343651_ext`（`AppID: tt5a8e2c33c4fe340501`，`CardAppID: ttba88cc3524f8d40122`）  
> **CLI / Skill 基线**：`@open-dy/interest-card-cli@0.1.3`（Node.js `v24.22.2`）

## 核心迁移原则

1. **最大程度复用成熟玩法与美术资产**：完整保留原项目 6×7 棋盘、3 条甜品合成链 + 纪念甜品（20 种图鉴）、2 台母体与受控保底、连击与 15 秒猫猫踩奶 Fever、幸运泡泡、5 区域 × 3 阶翻新、6 只流浪猫店员、备餐冰箱、三槽防死锁订单、5 单礼盒、6 单 VIP 加急、每日同题品鉴、定时三餐与 30 分钟补给、15 项成就与水彩绘本原画。
2. **绝不简单套壳**：利用抖音兴趣卡「信息流轻互动卡面 + 完整经营落地页」双层形态，将首屏改造成「帮小猫合出今日招牌甜品」2 步点击二合互动，并通过 `path` query + `Storage` 双通道把卡面热身成果交接为落地页开店迎新礼。
3. **严格遵守抖音官方规范**：零小红书 API 残留、零浏览器 DOM 兼容分支、零外站接口请求、所有素材托管至抖音官方 CDN 且单图严格控体、全链路通过 `interest-card-cli verify --full` 与沙箱浏览器真实交互截图验收。

## 文档导航

| 文档 | 内容摘要 |
| --- | --- |
| [platform-research.md](./platform-research.md) | Phase 1 环境核验、CLI 0.1.3 与 7 份官方 Skill 规范学习摘要、开放域判定 |
| [capability-matrix.md](./capability-matrix.md) | 10 项平台核心能力核实表（支持状态、官方实现方式、降级方案） |
| [feature-mapping.md](./feature-mapping.md) | 原项目代码审计、design.md 与真实代码差异核对、功能与资产复用/清理清单 |
| [interaction-design.md](./interaction-design.md) | 抖音信息流卡面轻互动 + 完整经营落地页 + 双端衔接路径设计 |
| [architecture.md](./architecture.md) | 四层解耦技术架构（核心引擎 / 视觉渲染 / 平台适配 / 开放域服务端） |
| [data-model.md](./data-model.md) | 存档 Schema v2、v1→v2 兼容迁移、卡面 CardDataModel 与双通道状态交接 |
| [implementation-plan.md](./implementation-plan.md) | P0 / P1 / P2 分级实施路线图与里程碑 PR 检查点 |
| [testing-report.md](./testing-report.md) | 单元测试、CLI 校验、沙箱浏览器交互截图、视觉审美评审与合规审计报告 |
| [known-limitations.md](./known-limitations.md) | 平台限制、未实现/改版功能说明与后续演进建议 |
| [original-design.md](./original-design.md) | 原小红书项目 `design.md` 原文归档（未覆盖修改） |
