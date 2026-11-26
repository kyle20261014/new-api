# 魔丸 AI 工作台原型

独立前端演示，不依赖后端、生产认证或真实模型 API。所有生成、计费、渠道与资产均为本地模拟。

## 启动

```powershell
cd web
bun install --frozen-lockfile
bun run demo:dev       # http://127.0.0.1:4173
bun run demo:build     # 输出 dist-demo
bun run demo:preview   # 静态预览 http://127.0.0.1:4173
```

演示入口为 `src/demo-main.tsx` 与 `rsbuild.demo.config.ts`，不加载生产 `main.tsx`、路由树或生产 i18n 初始化。

## 演示内容

- 143 个模型：40 聊天、24 图片、73 视频、6 音频；型号参数由本地配置驱动，不使用统一参数代替。
- 聊天本地流式输出、停止、重试、引用、复制、推理过程、附件、历史、比较与产物卡片。
- 图片/视频/音频任务全生命周期、进度、取消、失败退款、重试、下载、任务列表与多图产物。
- 18 项本地音视频处理，图片变换使用 Canvas 实际执行；视频/音频输出使用已交付的本地固定样例并明确标注。
- 智能体目录与独立工作区（一键生 PPT、深度研究/报告研读、无限画布 / 无限画布 S2、多模型协作、视频/图像/漫剧/数字人/音乐 MV 等），支持本地任务运行、分步确认、历史恢复与安全删除。
- 灵感作品广场（14 类目筛选、标签检索、收藏与使用记录持久化、使用作品带回提示词与参数至对应模型工作区）。
- 高级设置、技能、长期记忆、渠道、资产、开放 API 后续阶段入口说明、1056 条来源覆盖表、样例产物清单与二维码同屏模拟。

## 数据与状态

- 样例文件：`demo-public/llm-demo/fixtures/`，清单见 `data/artifacts.ts` 与 `/llm-demo/fixtures/fixture-manifest.json`。
- 本地状态：Zustand 持久化键 `mowan-llm-demo-v1`；附件 Blob 存 IndexedDB `mowan-llm-demo/asset-blobs`。
- 刷新后未完成任务会继续；重置入口在侧栏“演示控制”，会清空任务、账本、资产与本地状态。
- 演示异常开关：失败、超时、断流、额度不足、慢网络；均只影响下一次本地模拟。

## 验证

```powershell
bun check -b
bunx vitest run src/features/mowan/llm-demo
bunx oxlint src/demo-main.tsx src/features/mowan/llm-demo
bun run demo:build
bun run build
```

## 边界

- 不发起真实 AI 调用、计费、认证或生产 `/api` 请求。
- 二维码为同屏文案与扫码引导模拟，不生成可访问的外部地址。
- 音视频处理中无法在浏览器逐帧实现的操作使用本地固定样例，并在界面标注；不伪称为真实转码。
