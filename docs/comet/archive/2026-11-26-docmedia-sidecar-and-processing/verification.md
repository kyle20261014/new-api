---
generated_from_state_version: 1
---

# 验证

## 当前结果

- 结果: **已归档**
- 验证情况: **已完成检查，验证结果已确认**
- 目标周期: 1
- 迭代: 1
- 验证器尝试次数: 1
- 完成时间: 2026-11-26T21:34:51+08:00
- 摘要: Independent R2 read-only verification of docmedia-sidecar-and-processing at 58981d4e081921ad6c02a7b5c1083395e02f9eca passed across A9, A10, and A11, including live uvicorn FastAPI HTTP interop against exact Go-wire DOCX/PPTX/PDF payloads, all 18 real ffmpeg/ffprobe ops, security/saturation guards, 133-key 7-locale parity, vitest 19/19, and clean git status.

## 验收

| 编号 | 结果 | 来源 | 验收项 | 原因 |
| --- | --- | --- | --- | --- |
| A10 | passed | specs/llm-workspace/spec.md | 18 项音视频与图像媒体处理引擎：结合受控宿主机 ffmpeg/ffprobe 异步队列（参数数组白名单、-protocol_whitelist file,pipe、并发信号量与超时熔断）与前端 Canvas/WebCodecs，完整跑通 1 项探测 query、6 项图片处理（convert/compress/resize/crop/rotate/flip）、10 项视频处理（trim/gif/extract/mute/dub/bgm/speed/join/screenshot/reverse）与 1 项音频音量调节 volume，产物可下载并一键存回资产库。 | All 18 controlled ffmpeg/ffprobe ops, typed exec.CommandContext args, -protocol_whitelist file,pipe, path confinement, semaphore/timeout, MIME/size/billing.md saturation guards, PG-safe mowan_media_jobs, Range streaming, delete, and save-asset verified. |
| A11 | passed | specs/llm-workspace/spec.md | 媒体处理多入口与对话内双向素材联动：支持从输入框工具条、资产库、生图/生视频结果卡片一键带入素材，以及在开启媒体处理的聊天中同时支持直接剪辑处理用户上传的附件和本对话内 AI 刚生成的图/视频/音频结果，在会话流与历史记录中返回真实可播放/下载的处理卡片。 | Frontend 18-op workbench, Canvas fast path, HelpPopover per op, 133-key 7-locale parity, multi-entry prefill, and bidirectional chat_attachment + chat_generated processing + ChatMediaResultCard verified. |
| A9 | passed | specs/llm-workspace/spec.md | 可插拔 Python 文档/媒体 Sidecar 与纯 Go 保底引擎：交付 uv 管理的无状态 Python Sidecar（workers/docmedia/：PyMuPDF + pdfplumber 高精跨页表格、文档章节大纲 Outline 与 bbox 坐标提取、python-pptx 母版级 PPTX 生成、python-docx/docxtpl 标准 DOCX 生成，扫描页按需回调网关视觉/OCR 模型）与 Go excelize/v2 + 基础解析及大纲保底实现，Sidecar 在线时输出高精解析与文档产物，离线时平滑降级不阻塞主网关。 | uv Python Sidecar (PyMuPDF/pdfplumber outline+bbox+cross-page tables+scanned pages, python-pptx/python-docx/docxtpl) + Go HybridEngine/SidecarClient/GoFallbackEngine (excelize/v2, OOXML/MD/CSV/basic PDF) + normalized non-null JSON contract, FastAPI 422 array detail parsing, Pydantic v2 None coercion, direct go.mod deps, and live uvicorn interop verified. |

## 检查

| Agent 报告的检查 | 结果 | 执行与证据 |
| --- | --- | --- |
| python-sidecar-pytest-and-live-interop | passed | uv run --no-sync pytest -v (7/7) + live uvicorn docmedia.app:app HTTP interop for programmatic DOCX, docxtpl DOCX, cover-only/sparse PPTX, 422 array detail, and PDF parse all passed |
| go-test-docproc-mediaworker-router | passed | GOWORK=off go test ./internal/mowan/docproc/... (4/4), ./internal/mowan/mediaworker/... (3/3 incl. all 18 real ffmpeg ops), ./router/... passed |
| go-vet-gofmt-isolation | passed | go vet on docproc/mediaworker/router/middleware/relaykit/tokenkit passed; gofmt clean; go.mod direct excelize/v2 verified |
| frontend-vitest-typecheck-lint-format-i18n | passed | vitest (6 files/19 tests), typecheck (1,818 files), scoped oxlint (0 warnings/errors), oxfmt --check, 133-key 7-locale parity all passed |

### Builder 报告的证据

以下为 Builder 报告，不等同于 Runtime 检查凭据或独立验收结果。


## 阻塞项

_无。_

## 风险与跳过的工作

_未报告风险。_

## 之前的迭代

_没有之前的迭代。_



## 结论

Independent R2 read-only verification of docmedia-sidecar-and-processing at 58981d4e081921ad6c02a7b5c1083395e02f9eca passed across A9, A10, and A11, including live uvicorn FastAPI HTTP interop against exact Go-wire DOCX/PPTX/PDF payloads, all 18 real ffmpeg/ffprobe ops, security/saturation guards, 133-key 7-locale parity, vitest 19/19, and clean git status.
