# Mowan 客户端统一桥接契约（`window.__MOWAN_BRIDGE__`）

本文档约定 Web 前端（`web/src/lib/mowan-bridge/`）与原生外壳（桌面端 Tauri 2.0、移动端 Capacitor）之间的最小公共桥接接口。

## 设计原则

1. **Web 端零额外构建依赖**：前端不直接导入 `@tauri-apps/*` 或 `@capacitor/*`，只通过运行时探测 `window.__MOWAN_BRIDGE__` / `window.Capacitor` 与客户端通信，普通浏览器访问时自动降级为标准 Web API。
2. **原生外壳主动注入**：
   - 桌面端（Tauri 2.0）：在 `WebviewWindowBuilder::initialization_script` 中向页面注入 `window.__MOWAN_BRIDGE__`。
   - 移动端（Capacitor）：后续通过自定义初始化脚本或 `window.Capacitor` 适配层对齐同一套契约。

## 契约对象结构

```ts
export type MowanClientPlatform = 'web' | 'desktop' | 'mobile'
export type MowanClientOS = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'unknown'
export type MowanResolvedTheme = 'light' | 'dark'

export interface MowanClientInfo {
  platform: MowanClientPlatform
  os: MowanClientOS
  version: string
  channel: string // 例如: 'desktop-tauri' | 'mobile-capacitor' | 'ios-appstore'
}

export interface MowanNativeBridge {
  getClientInfo(): Promise<MowanClientInfo> | MowanClientInfo
  syncTheme(theme: MowanResolvedTheme): Promise<void> | void
  openExternalUrl(url: string): Promise<void> | void
  saveBase64File?(payload: {
    filename: string
    mimeType: string
    base64: string
  }): Promise<boolean>
  checkForUpdates?(): Promise<{
    supported: boolean
    available: boolean
    version?: string
    message?: string
  }>
}
```

## 原生发往 Web 的事件约定

- 自定义 DOM 事件 `mowan:native-navigate`：
  - `detail`: `{ path: string }`（仅允许以 `/` 开头的站内相对路径，如 `/workspace`、`/oauth/github?code=...`）
  - Web 端监听后使用 TanStack Router 安全跳转，避免整页刷新丢失状态。
