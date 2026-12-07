# 轻互动小游戏可复用研发知识库（Playbook）

> **定位**：面向未来所有全新轻互动小游戏项目（不同玩法、不同题材、不同美术风格）的可复用方法论、工程标准、平台适配手册与 AI 协作指南。  
> **使用对象**：人类研发/产品/设计，以及负责启动或迭代新项目的 AI Coding Agent。  
> **沉淀来源**：基于本仓库真实落地项目、完整 Git 演进记录、多轮代码审计与实机/沙箱验证提炼而成；已剥离具体项目的题材与数值细节，仅保留可跨项目迁移的方法与约束。

---

## 1. 标签体系与阅读约定

为了避免将「单一平台的临时限制」误当成「通用研发真理」，也为了诚实区分「经过真实运行验证的做法」与「建议性方法」，本知识库统一使用以下双维度标签：

### 适用范围标签
- **`[通用经验]`**：跨玩法、跨风格、跨端可复用的产品、架构、视觉、文案与 AI 协作原则。
- **`[平台特有 · 抖音兴趣卡/小程序]`**：仅适用于抖音信息流兴趣卡（OpenCard / OpenLynx）、抖音小程序（Taro + React）及抖音云托管服务端的特有约束与接口机制。切换微信小游戏、纯 H5 或原生引擎时需重新评估。

### 证据成熟度标签
- **`[已验证实践]`**：已在本仓库真实代码、自动化测试、Git 修复记录或平台校验流水线中落地并验证有效。
- **`[现存不足与改进建议]`**：当前仓库中客观暴露出的遗留缺口、妥协方案或维护隐患，新项目应直接规避。
- **`[合理推断/建议]`**：基于工程规律与现有架构边界推导出的推荐方法，尚未在多项目规模化验证，实施时需结合新项目实测确认。

---

## 2. 知识库目录导航

| 编号 | 文档 | 核心内容 | 建议阅读时机 |
| :--- | :--- | :--- | :--- |
| 01 | [01-product-design.md](./01-product-design.md) | 轻互动玩法选题判断、MVP 范围切割、首局承接与无重复 CTA、爽感反馈闭环、轻量社交传播与克制转化 | 立项评估、需求拆解、体验走查 |
| 02 | [02-technical-architecture.md](./02-technical-architecture.md) | 纯逻辑引擎与宿主解耦、单向状态流、多项目共享代码同步、弱网降级与防竞态、服务端防刷与安全 LLM 网关 | 建仓选型、骨架搭建、代码 Review |
| 03 | [03-platform-integration.md](./03-platform-integration.md) | Web 思维迁移陷阱、卡面/落地页生命周期与状态传递、安全区与短槽位适配、资源体积红线、CLI 预检与发布闭环 | 接入平台能力、排查端侧异常、提审前 |
| 04 | [04-visual-design.md](./04-visual-design.md) | 设计基线先于写码、程序化 Canvas vs CSS vs 静态图选型、素材规范与多批 AI 风格一致提示词、微动效性能红线 | 确定美术方向、制作素材、视觉打磨 |
| 05 | [05-copywriting.md](./05-copywriting.md) | 标题/CTA/HUD/结果页精简法则、情绪价值与裂变段位表达、去营销化与去机械感文案审查 | 撰写界面文案、提审前文案大扫除 |
| 06 | [06-ai-coding-workflow.md](./06-ai-coding-workflow.md) | AI Coding 端到端协作流、大任务分阶段拆解、防擅自重构边界控制、验证门禁与拒绝伪测试 | 每次派发 AI 编码任务之前 |
| 07 | [07-lessons-learned.md](./07-lessons-learned.md) | 来自真实提交与实测的踩坑复盘（平台 API、Canvas、音频、短槽位、契约漂移、工具链卡死等），统一六段式结构 | 踩坑排查、新项目避坑自检 |
| 08 | [08-checklists-and-templates.md](./08-checklists-and-templates.md) | 开箱即用的立项模板、视觉 Prompt 模板、文案审查表、发版工程清单、视觉动效验收表与 AI 分阶段任务 Prompt | 直接复制到新项目中使用 |

---

## 3. 新项目启动最小阅读路径

### 路径 A：启动一个全新轻互动小游戏（人类 + AI Agent）
1. **立项与设计阶段**：先读 [01-product-design.md](./01-product-design.md) 与 [05-copywriting.md](./05-copywriting.md)，用 [08-checklists-and-templates.md](./08-checklists-and-templates.md) 中的「立项与需求分析模板」确定核心循环、MVP 范围与文案预算。
2. **视觉与素材阶段**：读 [04-visual-design.md](./04-visual-design.md)，先落盘项目的 `DESIGN.md` 与色彩/材质/比例规范，再生产素材或编写渲染层。
3. **架构与编码阶段**：读 [02-technical-architecture.md](./02-technical-architecture.md)、[03-platform-integration.md](./03-platform-integration.md) 与 [06-ai-coding-workflow.md](./06-ai-coding-workflow.md)，建立「纯 TS 引擎 → Controller Hook → View → 平台桥接层」分层，并配置共享同步与零依赖核心单测。
4. **验收与发版阶段**：逐项对照 [07-lessons-learned.md](./07-lessons-learned.md) 避坑，用 [08-checklists-and-templates.md](./08-checklists-and-templates.md) 完成「工程上线清单 + 视觉动效清单 + 文案清单」三道门禁。

### 路径 B：AI Agent 接手现有项目做迭代或专项优化
1. 先读 [06-ai-coding-workflow.md](./06-ai-coding-workflow.md) 明确“先读代码、锁边界、最小改动、不擅自重构”铁律。
2. 按改动领域定向查阅对应章节：
   - 改交互/动效/渲染 → [04-visual-design.md](./04-visual-design.md) + [03-platform-integration.md](./03-platform-integration.md)
   - 改文案/结算页/CTA → [05-copywriting.md](./05-copywriting.md) + [01-product-design.md](./01-product-design.md)
   - 扩充内容库/改接口/改服务端 → [02-technical-architecture.md](./02-technical-architecture.md) + [07-lessons-learned.md](./07-lessons-learned.md)

---

## 4. 与仓库既有项目文档的关系

本知识库（`docs/playbook/`）定位为**跨项目可复用方法论**，与仓库内既有文档职责严格分离、互不覆盖：

- 仓库总览与多项目工程约定：[README.md](../../README.md)
- 编码与性能底线速查：[GUIDELINES.md](../../GUIDELINES.md)
- 抖音平台全栈能力基线：[douyin-platform-capabilities.md](../douyin-platform-capabilities.md)
- 抖音兴趣卡发布前门禁：[interest-card-release-gate.md](../interest-card-release-gate.md)
- 具体项目级迁移与设计文档（仅作案例参考，不作为通用标准）：[migration-plan-color-challenge.md](../migration-plan-color-challenge.md)

---

## 5. 知识库演进维护原则 `[合理推断/建议]`

1. **只沉淀跨项目规则，不堆积单项目数值**：具体游戏的关卡表、配色表、角色文案留在各自项目目录内，只有抽象出的“数据结构设计法、防重校验法、文案压缩法”才进入 `docs/playbook/`。
2. **先证后记**：任何新踩的坑进入 [07-lessons-learned.md](./07-lessons-learned.md) 时，必须写清复现场景、根因与验证过的预防措施，无法验证的猜想必须显式标注 `[合理推断/建议]`。
3. **随项目迭代反向校准**：每完成一个新小游戏上线后，将“哪些规范真的省了时间、哪些规范落了灰、哪些新坑未被覆盖”回写到本知识库。
