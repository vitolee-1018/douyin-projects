# 抖音官方 API 与通用桥接（Shared API）

此目录存放跨兴趣卡复用的抖音官方能力与轻量基础封装，统一通过根目录 `node scripts/sync-shared.mjs` 同步到各卡片工程中（因 `interest-card-cli push` 仅上传单个工程目录到平台沙箱，切勿直接跨目录 `../../shared` 引用）。

## 当前已沉淀模块

### `dy-microapp-bridge.ts`
面向抖音兴趣卡落地页的轻量、零外部依赖平台桥接层：

1. **安全存储封装**：`readStorageJson` / `writeStorageJson` / `removeStorageSafe`，统一使用 `Taro.*StorageSync`（严禁 `localStorage`），带异常捕获避免配额/序列化崩溃。
2. **60ms 节流短震动**：`vibrateShortSafe`，防止连点合成为真机马达带来刺耳高频抖动。
3. **屏幕常亮与分享菜单**：`setKeepScreenOnSafe`、`enableShareMenuSafe`。
4. **非阻塞轻提示总线（`subscribeToast` + `showToastSafe`）**：
   - 当页面挂载了自定义顶部轻提示胶囊（如 `FloatingToast`）并调用 `subscribeToast` 订阅后，`showToastSafe(title, icon)` 会优先路由到自定义三态轻提示胶囊（`info` / `success` / `warn`，`pointer-events-none` 点击完全透传），彻底替代抖音默认阻塞画面中心的黑色系统 Toast；
   - 未挂载订阅者时自动平滑降级为原生 `Taro.showToast`，确保对存量项目 100% 向后兼容。
5. **短音效轮询池（`MiniappAudioPlayer`）**：
   - 基于 `Taro.createInnerAudioContext` 轮询池 + `onCanplay` / `pendingPlay` 状态机解决小程序端首播静默丢音；
   - 自动调用 `setInnerAudioOption({ obeyMuteSwitch: false })`；
   - `destroy()` 前先对称解绑所有事件监听再停止销毁，防止页面切换内存泄漏。

> **维护约定**：严禁直接修改各卡片工程内同步生成的 `src/lib/dy-microapp-bridge.ts`，所有改动必须先修改 `shared/api/dy-microapp-bridge.ts`，再执行 `node scripts/sync-shared.mjs` 分发并用 `--check` 核验。
