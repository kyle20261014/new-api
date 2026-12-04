# 魔丸AI 桌面端（Tauri 2.0）

基于 Tauri 2.0 构建的魔丸AI 跨平台桌面客户端（支持 Windows / macOS / Linux），默认嵌入线上魔丸AI Web 端（`https://mw.vistalineglobal.com`）。

## 核心特性

- **单实例互斥**：重复点击桌面图标自动唤醒并聚焦已有主窗口。
- **系统托盘与后台驻留**：点击关闭按钮默认最小化到托盘；右键菜单支持显示窗口、回到首页、魔丸工作台、刷新、检查更新与退出。
- **窗口状态记忆**：自动记住上次窗口尺寸、位置与最大化状态（不记忆隐藏态，保证冷启动可见）。
- **启动探测、多线路预留与离线兜底**：启动时通过 Rust 探针依次检测候选线路连通性，网络不可达时停留在友好离线重试页；运行中断网自动提示重连。
- **外链、支付与 OAuth 闭环**：同源站内与 OAuth 白名单（GitHub / Discord / LinuxDO / 微信 / 飞书 / 微软等，支持 `MOWAN_OAUTH_HOSTS` 扩展）保留在应用内并附带“返回魔丸AI”悬浮条；外链与 `alipays://`、`weixin://`、`wxpay://` 等支付链接自动交由系统浏览器/外部应用打开，禁止不安全协议（如 `file://`）。
- **精简右键菜单与桌面快捷键**：正式版关闭 DevTools 并替换浏览器原生右键菜单为极简桌面菜单，支持 `F5`/`Ctrl+R` 刷新、`Alt+←/→` 前进后退、`Ctrl +/-/0` 缩放。
- **Deep Link 支持**：注册 `mowan://` 协议（如 `mowan://open?path=/workspace`），支持唤起并由前端路由无刷新跳转。
- **下载接管、完成提示与另存为**：WebView 标准下载自动落盘系统下载目录并防重名覆盖，完成后弹出带“打开文件 / 所在文件夹”按钮的轻量提示；前端可通过桥接调用原生“另存为”对话框。
- **防白屏底色与深浅标题栏联动**：预设深色首帧窗口底色防闪烁，注入 `window.__MOWAN_BRIDGE__` 自动同步原生深浅色标题栏与窗口背景色。
- **自动更新预留**：已集成 `tauri-plugin-updater` 与启动后延迟静默检查，配置更新源与签名公钥后即可启用带签名的在线更新。

## 本地开发与联调

1. 按仓库根目录 `AGENTS.md` 启动本地后端（`:3000`）与前端（`:5173`）。
2. 在 `clients/desktop/` 执行：

```powershell
bun install
bun run dev
```

开发模式默认加载 `http://127.0.0.1:5173`；可通过环境变量临时指向任意地址：

```powershell
$env:MOWAN_DESKTOP_URL = 'https://mw.vistalineglobal.com'
bun run dev
```

## 常用脚本

```powershell
bun run icons   # 根据 ../shared/brand/icon.png 重新生成全平台图标
bun run test    # 运行 Rust 单元测试
bun run check   # Rust 类型与编译检查
bun run build   # 构建当前平台正式安装包（默认指向 https://mw.vistalineglobal.com）
```

## 启用自动更新（可选）

1. 使用 `bun run tauri signer generate -w ~/.tauri/mowan.key` 生成签名密钥对。
2. 在 GitHub 仓库配置：
   - Secret: `TAURI_SIGNING_PRIVATE_KEY`（与可选 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`）
   - Variable: `MOWAN_UPDATER_PUBKEY`、`MOWAN_UPDATER_ENDPOINT`
3. 参考 `src-tauri/tauri.updater.example.conf.json`，推送 `desktop-v*` 标签后 `.github/workflows/release-desktop.yml` 将自动生成三端安装包与更新签名产物。
