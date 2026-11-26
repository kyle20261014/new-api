import type { ArtifactFixture, DocumentPayload } from '../types'

const FIXTURE_ROOT = '/llm-demo/fixtures'

export interface FixtureEntry extends ArtifactFixture {
  title: string
  description: string
  mappedTo: string[]
}

const make = (
  id: string,
  file: string,
  mime: string,
  bytes: number,
  role: ArtifactFixture['role'],
  title: string,
  description: string,
  mappedTo: string[],
  note = '本地演示样例，非原站生成产物。',
  media?: ArtifactFixture['media']
): FixtureEntry => ({
  id,
  url: `${FIXTURE_ROOT}/${file}`,
  mime,
  bytes,
  sha256: '',
  role,
  demo: true,
  media,
  title,
  description,
  mappedTo,
  note,
})

export const FIXTURES: FixtureEntry[] = [
  make(
    'image-landscape',
    'result-landscape.png',
    'image/png',
    17051,
    'result',
    '横版图片结果',
    'TT Image 结果卡横版 2K 比例预览，可下载真实 PNG。',
    ['图片生成 · 产物卡', '图片下载 · 格式选择'],
    undefined
  ),
  make(
    'image-portrait',
    'result-portrait.jpg',
    'image/jpeg',
    70920,
    'result',
    '竖版图片结果',
    '竖版 2:3 结果的 JPEG 样例，用于比例切换与下载测试。',
    ['图片生成 · 比例切换', '图片任务 · 下载']
  ),
  make(
    'image-transparent',
    'result-transparent.png',
    'image/png',
    6398,
    'result',
    '透明背景 PNG',
    '带 Alpha 通道的演示 PNG；可在棋盘格背景上检查透明区域。',
    ['图片参数 · 透明背景', '图片任务 · 下载']
  ),
  make(
    'image-gif',
    'result.gif',
    'image/gif',
    37659,
    'result',
    'GIF 动图结果',
    '真实 GIF 样例；对应 TT Image 2.6 的 GIF 帧数与帧间隔条件参数。',
    ['图片参数 · GIF 条件参数', '图片下载 · GIF']
  ),
  make(
    'image-edit-before',
    'edit-before.jpg',
    'image/jpeg',
    25332,
    'result',
    '编辑前',
    '媒体处理面板的输入原图。',
    ['音视频处理 · 编辑前', '附件与资产 · 图片预览']
  ),
  make(
    'image-edit-after',
    'edit-after.jpg',
    'image/jpeg',
    23783,
    'result',
    '编辑后',
    '媒体处理面板的可下载输出；参数变化会更新说明。',
    ['音视频处理 · 编辑后', '媒体处理 · 下载输出']
  ),
  make(
    'image-scene',
    'scene.jpg',
    'image/jpeg',
    67021,
    'input',
    '场景参考图',
    '用于参考生、首帧与多图融合槽位的演示输入。',
    ['视频参数 · 参考图', '图片生成 · 参考图']
  ),
  make(
    'image-portrait-input',
    'portrait.jpg',
    'image/jpeg',
    38127,
    'input',
    '人像参考图',
    '用于数字人、动作控制与角色替换的演示输入。',
    ['视频参数 · 数字人图片', '视频参数 · 角色图片']
  ),
  make(
    'image-first-frame',
    'first-frame.jpg',
    'image/jpeg',
    61662,
    'input',
    '首帧',
    '首帧/尾帧槽位的演示输入。',
    ['视频参数 · 首帧']
  ),
  make(
    'image-last-frame',
    'last-frame.jpg',
    'image/jpeg',
    61817,
    'input',
    '尾帧',
    '首尾帧过渡的演示尾帧。',
    ['视频参数 · 尾帧']
  ),
  make(
    'image-prop',
    'prop.svg',
    'image/svg+xml',
    457,
    'input',
    'SVG 道具图',
    '矢量参考图，用于检查 SVG 预览与上传格式支持。',
    ['附件与资产 · SVG 预览']
  ),
  make(
    'video-landscape',
    'video-landscape.mp4',
    'video/mp4',
    124253,
    'result',
    '横版视频结果',
    'H.264/AAC 960×540、6 秒；浏览器原生播放与下载。',
    ['视频生成 · 结果卡', '视频任务 · 下载'],
    '视频为本地演示样例，非真实模型生成。',
    {
      duration: '6.000000',
      streams: [
        { codec_type: 'video', codec_name: 'h264', width: 960, height: 540 },
        { codec_type: 'audio', codec_name: 'aac' },
      ],
    }
  ),
  make(
    'video-portrait',
    'video-portrait.mp4',
    'video/mp4',
    120435,
    'result',
    '竖版视频结果',
    'H.264/AAC 540×960、6 秒；用于 9:16 画幅结果预览。',
    ['视频生成 · 画幅切换', '视频任务 · 预览'],
    undefined,
    {
      duration: '6.000000',
      streams: [
        { codec_type: 'video', codec_name: 'h264', width: 540, height: 960 },
        { codec_type: 'audio', codec_name: 'aac' },
      ],
    }
  ),
  make(
    'video-processed',
    'processed.mp4',
    'video/mp4',
    54366,
    'result',
    '处理后视频',
    '静音、翻转、降饱和后的 6 秒演示视频；处理面板可播放。',
    ['音视频处理 · 翻转/静音/饱和度', '媒体处理 · 输出'],
    undefined,
    {
      duration: '6.000000',
      streams: [
        { codec_type: 'video', codec_name: 'h264', width: 960, height: 540 },
      ],
    }
  ),
  make(
    'video-trimmed',
    'trimmed.mp4',
    'video/mp4',
    60866,
    'result',
    '裁剪后视频',
    '3 秒裁剪结果，用于展示时长参数对输出的影响。',
    ['音视频处理 · 截取'],
    undefined,
    {
      duration: '3.000000',
      streams: [
        { codec_type: 'video', codec_name: 'h264', width: 960, height: 540 },
        { codec_type: 'audio', codec_name: 'aac' },
      ],
    }
  ),
  make(
    'video-reference',
    'reference.mp4',
    'video/mp4',
    124253,
    'input',
    '参考视频',
    '动作控制、角色替换与视频参考的演示输入。',
    ['视频参数 · 参考视频']
  ),
  make(
    'video-frame',
    'frame.jpg',
    'image/jpeg',
    61662,
    'result',
    '视频截帧',
    '截帧导出的 JPEG；媒体处理面板可生成并下载。',
    ['音视频处理 · 截帧']
  ),
  make(
    'audio-song',
    'song.mp3',
    'audio/mpeg',
    193140,
    'result',
    '歌曲样例',
    '12 秒合成旋律音乐（非真人演唱），用于 Suno 与海螺音乐结果卡。',
    ['音频生成 · 歌曲模式', '音频任务 · 播放'],
    '合成旋律，不是真人歌曲。',
    {
      duration: '12.000000',
      streams: [{ codec_type: 'audio', codec_name: 'mp3' }],
    }
  ),
  make(
    'audio-instrumental',
    'instrumental.wav',
    'audio/wav',
    1058444,
    'result',
    '纯音乐样例',
    '12 秒器乐 WAV，用于纯音乐模式结果。',
    ['音频生成 · 纯音乐模式'],
    undefined,
    {
      duration: '12.000000',
      streams: [{ codec_type: 'audio', codec_name: 'pcm_s16le' }],
    }
  ),
  make(
    'audio-voice',
    'voice.mp3',
    'audio/mpeg',
    258759,
    'result',
    '语音合成样例',
    '16 秒中文 System.Speech 合成语音，用于 TTS 结果与音色试听。',
    ['豆包语音合成 · 结果', '音色库 · 试听'],
    '本机语音合成样例，非云端真人录音。',
    {
      duration: '16.088934',
      streams: [{ codec_type: 'audio', codec_name: 'mp3' }],
    }
  ),
  make(
    'audio-source',
    'voice-source.wav',
    'audio/wav',
    709568,
    'input',
    '克隆音源',
    '16 秒 WAV，满足 10 秒–5 分钟必需克隆输入要求。',
    ['海螺语音克隆 · 必需音源']
  ),
  make(
    'audio-clone-reference',
    'clone-reference.wav',
    'audio/wav',
    308778,
    'input',
    '参考音频',
    '7 秒可选参考音频，用于验证 ≤8 秒限制。',
    ['海螺语音克隆 · 可选参考音频']
  ),
  make(
    'audio-clone-sample',
    'clone-sample.ogg',
    'audio/ogg',
    25575,
    'input',
    '过短音源',
    '5 秒 OGG，用于验证低于 10 秒时被拦截。',
    ['海螺语音克隆 · 时长校验']
  ),
  make(
    'audio-bgm',
    'bgm.mp3',
    'audio/mpeg',
    193140,
    'result',
    'BGM 与拼接素材',
    '12 秒合成音乐，用于添加 BGM、拼接与音轨操作。',
    ['音视频处理 · 加 BGM']
  ),
  make(
    'audio-extracted',
    'extracted-audio.mp3',
    'audio/mpeg',
    258759,
    'result',
    '提取音轨',
    '从演示视频中提取的 MP3 音轨。',
    ['音视频处理 · 提取音轨']
  ),
  make(
    'doc-xlsx',
    'sample.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    5275,
    'result',
    'Excel 样例',
    '含 143 个型号统计的可用 xlsx，可由 Excel/WPS 打开。',
    ['生成文档 · Excel', '产物下载 · xlsx']
  ),
  make(
    'doc-docx',
    'sample.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    37132,
    'result',
    'Word 样例',
    '结构化产品说明文档，可由 Word/WPS 打开。',
    ['生成文档 · Word', '产物下载 · docx']
  ),
  make(
    'doc-pptx',
    'sample.pptx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    30878,
    'result',
    'PPT 样例',
    '3 页演示文稿，可打开并放映。',
    ['生成文档 · PPT', '产物下载 · pptx']
  ),
  make(
    'doc-txt',
    'sample.txt',
    'text/plain',
    140,
    'result',
    '纯文本样例',
    'UTF-8 文本文件，可下载并查看。',
    ['生成文档 · 文本']
  ),
  make(
    'web-sample',
    'web-sample.html',
    'text/html',
    1167,
    'result',
    '网页沙箱样例',
    '可直接运行的 HTML/CSS/JS 单页，用于网页生成卡片。',
    ['网页生成 · 运行预览', '网页生成 · 下载 HTML']
  ),
  make(
    'source-long-document',
    'long-document.md',
    'text/markdown',
    314174,
    'input',
    '大文档',
    '约 307KB 的 Markdown，用于触发切块阈值与自动摘要。',
    ['高级设置 · 大文档切块阈值', '大文档自动摘要']
  ),
  make(
    'skill-md',
    'skill-sample.md',
    'text/markdown',
    214,
    'skill-import',
    '技能导入 Markdown',
    '有效 YAML front-matter 与正文的导入样例。',
    ['技能广场 · 导入 .md']
  ),
  make(
    'skill-txt',
    'skill-sample.txt',
    'text/plain',
    214,
    'skill-import',
    '技能导入 TXT',
    '纯文本技能导入样例。',
    ['技能广场 · 导入 .txt']
  ),
  make(
    'skill-zip',
    'skill-sample.zip',
    'application/x-zip-compressed',
    299,
    'skill-import',
    '技能导入 ZIP',
    '含 SKILL.md 的压缩包样例；演示环境读取文本清单。',
    ['技能广场 · 导入 .zip']
  ),
]

export const FIXTURE_GROUPS: { id: string; labelKey: string; ids: string[] }[] =
  [
    {
      id: 'images',
      labelKey: 'artifact.group.images',
      ids: [
        'image-landscape',
        'image-portrait',
        'image-transparent',
        'image-gif',
      ],
    },
    {
      id: 'image-inputs',
      labelKey: 'artifact.group.inputs',
      ids: [
        'image-scene',
        'image-portrait-input',
        'image-first-frame',
        'image-last-frame',
        'image-prop',
        'video-frame',
      ],
    },
    {
      id: 'media-process',
      labelKey: 'artifact.group.process',
      ids: [
        'image-edit-before',
        'image-edit-after',
        'video-processed',
        'video-trimmed',
        'audio-extracted',
        'audio-bgm',
      ],
    },
    {
      id: 'videos',
      labelKey: 'artifact.group.videos',
      ids: ['video-landscape', 'video-portrait', 'video-reference'],
    },
    {
      id: 'audio',
      labelKey: 'artifact.group.audio',
      ids: [
        'audio-song',
        'audio-instrumental',
        'audio-voice',
        'audio-source',
        'audio-clone-reference',
        'audio-clone-sample',
      ],
    },
    {
      id: 'documents',
      labelKey: 'artifact.group.documents',
      ids: ['doc-xlsx', 'doc-docx', 'doc-pptx', 'doc-txt'],
    },
    {
      id: 'web',
      labelKey: 'artifact.group.web',
      ids: ['web-sample', 'source-long-document'],
    },
    {
      id: 'skills',
      labelKey: 'artifact.group.skills',
      ids: ['skill-md', 'skill-txt', 'skill-zip'],
    },
  ]

export const DOCUMENT_SAMPLES: DocumentPayload[] = [
  {
    type: 'document',
    title: '143 型号统计 · Excel',
    format: 'xlsx',
    url: '/llm-demo/fixtures/sample.xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes: 5275,
  },
  {
    type: 'document',
    title: '产品演示说明 · Word',
    format: 'docx',
    url: '/llm-demo/fixtures/sample.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    bytes: 37132,
  },
  {
    type: 'document',
    title: '演示汇报 · PPT',
    format: 'pptx',
    url: '/llm-demo/fixtures/sample.pptx',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    bytes: 30878,
  },
  {
    type: 'document',
    title: '纯文本样例',
    format: 'txt',
    url: '/llm-demo/fixtures/sample.txt',
    mime: 'text/plain',
    bytes: 140,
  },
]

export function fixtureById(id: string): FixtureEntry | undefined {
  return FIXTURES.find((item) => item.id === id)
}
