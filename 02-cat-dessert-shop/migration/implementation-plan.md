# Phase 5：功能分级实施计划与 PR 检查点

## 分级实施策略

### P0：核心可玩闭环（优先贯通，保证双端可编译、可交互、可校验）
- [x] 纯 TS 核心引擎 `shared/cat-dessert-core/`（`catalog.ts` / `merge-engine.ts` / `types.ts`）+ 13 项 Node 单元测试通过
- [ ] `shared/assets/manifest.json` 注册同步清单并同步至 `02-cat-dessert-shop`
- [ ] `server/` 开放域模块：`CardDataModule` (`ALL /api/dy_card/data`) + `CatDessertModule`（卡面数据组装 + 轻量榜单 API）
- [ ] `opencard/` 兴趣卡卡面：「帮小猫合出今日招牌甜品」2 步点击二合轻互动 + 猫咪即时反馈 + 双通道交接 + `preloadMiniApp`
- [ ] 落地页 `src/` P0 闭环：`<CustomNavSpace />`、顶栏 HUD、实景橱窗 Canvas、3 槽订单栏、6×7 Merge-2 棋盘 Canvas（拖拽 + 点选双操控）、双母体生成、连击与 Fever、本地持久化存档 v2

### P1：完整经营体验（还原原项目全部核心玩法与长线系统）
- [ ] 店铺 5 大区域 × 3 阶翻新抽屉 + 母体升级 + 冰箱扩容 + 锁链自动解封 + S1 纪念甜品
- [ ] 6 只猫咪全员设定、摸猫回体（+5⚡ & +20% Fever）、新猫入店 3 句绘本剧情弹窗
- [ ] 备餐冰箱（存入/取出 + 金币杂货篮买奶瓶）与底部选中物品详情/路线指引/出售/3秒撤销条
- [ ] 甜品图鉴（20 种 + 首次发现领奖）、15 项成就与 6 级店长头衔、红点提示汇总
- [ ] 今日限定同题品鉴单（3 道菜逐道交付 + 效率分 + 当日印章）
- [ ] 幸运泡泡（20 秒金币戳破/过期变铜星糖）、5 单连单礼盒、6 单 VIP 限时双倍单、每日三餐 & 30 分钟定时补给、免费猫猫下午茶
- [ ] 6 款离线预合成短 `.wav` 烘焙/猫咪音效 + `MiniappAudioPlayer` 轮询池 + 60ms 节流震动 + 5 步可跳过新手引导

### P2：视觉资产托管、拍照出片与抖音传播能力
- [ ] 原项目水彩原画压缩优化（单图 `< 100 KB`）+ 512×512 图标 + 16:9 甜品屋横图 → **合并为一条平台 `reply`** 完成上传、9:16 算色背景图拼接、定制法式纯器乐 BGM 生成、基础信息图标与搜索词保存
- [ ] 3:4 拍立得自由摆拍模式（4 款滤镜、8 款贴纸、猫咪 4 姿态、甜品陈列、一键自动排位、改店名）
- [ ] 高清拍立得保存相册（严格遵循 `microapp-canvas-save-image` Flow + `onNeedPrivacyAuthorization`）
- [ ] 抖音好友分享直连「串门参观模式」（`useShareAppMessage` 携带店铺快照）+ 拍抖音入口 + 榜单抽屉

## 里程碑 PR 更新节奏

| 里程碑 | 内容 | GitHub PR 同步 |
| --- | --- | --- |
| **Milestone 1** | 环境升级、官方 Skill 学习、原项目审计、纯 TS 核心引擎 + 单元测试、`02-cat-dessert-shop` 空白工程初始化、`DESIGN.md` 与 `migration/` 全套初版文档 | Push 分支并创建 Draft PR |
| **Milestone 2** | P0 + P1 完整双端实现（服务端 + 卡面 + 落地页全玩法 + 水彩绘制器 + 短音效） | Commit & Push 更新 PR |
| **Milestone 3** | P2 拍照摆拍/相册保存/好友串门 + 平台合并 `reply` 托管全部高清素材/背景图/BGM/基础信息 | Commit & Push 更新 PR |
| **Milestone 4** | 全量 `verify --full`、沙箱浏览器双端交互截图目检、7 维度审美评审与优化、完整测试与合规报告 | Commit & Push 完结 PR |
