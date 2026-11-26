interface GuideContent {
  name: string
  heading: string
  intro: { text: string; strong?: boolean }[]
  sections: {
    title: string
    quote?: boolean
    paragraph?: string
    items?: { label: string; text: string }[]
  }[]
  summary?: string
}

// Chinese document snapshots, not synthesized descriptions or 143 fetched guides.
// Kimi: planning/.../evidence/chat-play-guide-loaded.json. Qwen: supplied Source screenshot.
export const SOURCE_MODEL_GUIDES: Partial<Record<string, GuideContent>> = {
  'chat-001': {
    name: 'Kimi K3',
    heading: '🧠 Kimi K3',
    intro: [
      { text: '月之暗面（Moonshot AI）推出的 ' },
      { text: '新一代旗舰思考大模型', strong: true },
      {
        text: '，始终开启深度思考，具备 1M 超长上下文，代码编写、复杂推理与智能体（Agent）能力全面升级。',
      },
    ],
    sections: [
      {
        title: '核心能力',
        items: [
          {
            label: '深度思考',
            text: '始终先推理再回答，适合复杂逻辑、规划与多步推理。',
          },
          {
            label: '代码编写',
            text: '长程代码生成与重构更可靠，适合工程级任务。',
          },
          {
            label: '智能体（Agent）能力',
            text: '擅长多步工具调用与任务编排。',
          },
          {
            label: '1M 超长上下文',
            text: '可一次性读取大型代码库与超长文档。',
          },
          {
            label: '视觉理解',
            text: '原生支持图片与视频输入，看图识图、视频内容分析一步到位。',
          },
        ],
      },
      {
        title: '附件功能',
        paragraph:
          '支持上传图片、视频与文档：图片与视频由模型原生视觉理解，文档会结合内容进行分析与作答。',
      },
      {
        title: '联网搜索',
        paragraph: '开启后由平台联网搜索工具获取实时信息，辅助回答时效性问题。',
      },
      {
        title: '适用场景',
        paragraph: '复杂推理、代码开发、技术问答、超长文档分析、智能体开发等。',
      },
    ],
    summary: '始终思考、1M 上下文、长于代码与智能体的旗舰大模型。',
  },
  'chat-040': {
    name: '千问 3.6 Flash',
    heading: '千问 3.6 Flash',
    intro: [
      { text: '高性价比快速版', strong: true },
      { text: '，原生多模态 + 深度思考 + 联网搜索，响应快、成本低。' },
    ],
    sections: [
      {
        title: '核心能力',
        quote: true,
        items: [
          { label: '响应快', text: 'Flash 档位速度优先，日常任务秒回' },
          {
            label: '深度思考',
            text: '遇到复杂问题会先推理再回答，提升回答质量',
          },
          { label: '联网搜索', text: '实时获取最新信息，新闻、数据都能查' },
          { label: '多模态理解', text: '图片、视频都能看懂分析，原生视觉能力' },
        ],
      },
    ],
  },
}
