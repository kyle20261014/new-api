# docmedia-sidecar-and-processing

子任务归档: llm-workspace

本归档仅覆盖以下已确认验收项。Spec 是 Parent 已确认内容的快照，不表示独立 Child Spec 变更或新增验收。

- A10: 18 项音视频与图像媒体处理引擎：结合受控宿主机 ffmpeg/ffprobe 异步队列（参数数组白名单、-protocol_whitelist file,pipe、并发信号量与超时熔断）与前端 Canvas/WebCodecs，完整跑通 1 项探测 query、6 项图片处理（convert/compress/resize/crop/rotate/flip）、10 项视频处理（trim/gif/extract/mute/dub/bgm/speed/join/screenshot/reverse）与 1 项音频音量调节 volume，产物可下载并一键存回资产库。
- A11: 媒体处理多入口与对话内双向素材联动：支持从输入框工具条、资产库、生图/生视频结果卡片一键带入素材，以及在开启媒体处理的聊天中同时支持直接剪辑处理用户上传的附件和本对话内 AI 刚生成的图/视频/音频结果，在会话流与历史记录中返回真实可播放/下载的处理卡片。
- A9: 可插拔 Python 文档/媒体 Sidecar 与纯 Go 保底引擎：交付 uv 管理的无状态 Python Sidecar（workers/docmedia/：PyMuPDF + pdfplumber 高精跨页表格、文档章节大纲 Outline 与 bbox 坐标提取、python-pptx 母版级 PPTX 生成、python-docx/docxtpl 标准 DOCX 生成，扫描页按需回调网关视觉/OCR 模型）与 Go excelize/v2 + 基础解析及大纲保底实现，Sidecar 在线时输出高精解析与文档产物，离线时平滑降级不阻塞主网关。

[Parent Spec](spec.md) · [来源与原始简报](archive-source.md) · [验收记录](verification.md)
