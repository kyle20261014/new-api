import type { ModelInfo } from '../types'

/** 143 models from feature-register.json models[] (40 chat / 24 image / 73 video / 6 audio). */
const MODELS_RAW: ModelInfo[] = [
  {
    id: 'image-001',
    name: 'TT Image 2.5',
    category: 'image',
    vendor: '大厂直供',
    description:
      '新一代图像模型 2.5 代，按次计费。标准版 / 增强版两档可选，比例与分辨率分开控制（1K/2K/4K，最高 3840×2160），画质新增超高与极致两档，支持透明背景输出、多图参考融合与提示词引导的局部编辑。文字渲染、复杂排版与人物细节一致性全面升级，适合海报、电商主图、社媒配图等生产级素材。',
    rating: 100,
    badge: 'NEW',
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-002',
    name: 'TT Image 2.5 官转',
    category: 'image',
    vendor: '大厂直供',
    description:
      'TT Image 2.5 官转：官方直连通道，按 token 精准计费、多退少补。能力与按次版完全一致：标准版 / 增强版两档，比例与分辨率分开控制（最高 4K），画质新增超高与极致两档，支持透明背景、多图参考与局部编辑。官方链路稳定性更高、分辨率与比例命中更精准，适合对画质与可控性要求苛刻的生产场景。',
    rating: 100,
    badge: 'NEW',
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-003',
    name: 'TT Image 2',
    category: 'image',
    vendor: '大厂直供',
    description:
      '新一代旗舰图像模型，发布即登顶全球盲测榜双第一（文生图与图片编辑）。语义理解、文字渲染与复杂排版全面升级：图表、信息图、漫画、高文字密度海报一次成型；图像输入默认高保真处理，人脸、Logo与产品细节在多轮编辑中稳定不走样。支持多图参考合成、提示词引导的局部编辑与自定义分辨率（最高可至2K以上），官方推荐用于客户可见的生产级素材，是追求首轮成功率的不二之选。',
    rating: 100,
    badge: 'NEW',
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-004',
    name: 'TT Image 2.6',
    category: 'image',
    vendor: '大厂直供',
    description:
      '新一代图像模型 2.6 代，按次计费。标准版 / 增强版两档可选，画质六档、复杂度三档自由搭配；除常规位图外，还能直接输出 SVG 矢量图与 GIF 小动图，GIF / SVG 与静图同价。适合图标、Logo、表情动图、海报与社媒配图。',
    rating: 100,
    badge: 'NEW',
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-005',
    name: 'TT Image 2.6 官转',
    category: 'image',
    vendor: '大厂直供',
    description:
      'TT Image 2.6 官转：官方直连通道，按 token 精准计费、多退少补。标准版 / 增强版两档可选，画质六档、复杂度三档自由搭配，支持透明背景与 GIF 小动图（帧数与每帧时长可调）。官方链路稳定性更高、尺寸命中更精准，适合对画质与可控性要求高的生产场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-006',
    name: 'MiniMax H3 图像',
    category: 'image',
    vendor: 'MiniMax',
    description:
      'MiniMax H3 图像：MiniMax 新一代图像模型，官方直连、按 token 精准计费。标准 / 极速两档可选，1K~4K 三档分辨率，支持 3:1 / 1:3 超宽画幅与最多 16 张参考图融合，默认 4K 超清出图。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-007',
    name: '即梦 5.5',
    category: 'image',
    vendor: '字节跳动',
    description:
      '字节跳动即梦 5.5 图像模型，在上一代基础上进一步提升画面质感、文字排版与创作意图还原，支持最多10张参考图的多图融合与局部编辑，提供 1K/1.5K/2K 三档分辨率与多种常用画幅，适合电商海报、品牌视觉与人像写真等场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-008',
    name: '纳米香蕉 2.1 按次',
    category: 'image',
    vendor: '大厂直供',
    description:
      '本系列新一代高速图像模型，按次计费。支持 1K/2K/4K 输出、最多14张参考图、多种画面比例，支持联网搜索与图片搜索接地、思考等级控制，适合电商素材、社媒图片等大批量快速出图场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-009',
    name: '纳米香蕉 2.1 官转',
    category: 'image',
    vendor: '大厂直供',
    description:
      '纳米香蕉 2.1 官转：官方直连通道，按实际用量（Token）计费。支持 1K/2K/4K 输出、最多14张参考图、多种画面比例，支持联网搜索/图片搜索接地与思考等级控制，官转链路稳定直连，适合电商、社媒素材大批量生产。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-010',
    name: 'TT Image 2 官转',
    category: 'image',
    vendor: '大厂直供',
    description:
      'TT Image 2 官转：官方直连通道，按token精准计费、多退少补。能力与按次版完全一致：全球盲测文生图与图片编辑双榜第一，复杂排版、文字渲染、多图参考合成与高保真编辑全面领先，人脸与品牌细节多轮编辑不走样，官方链路稳定性更高，适合对画质与稳定性要求苛刻的生产场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-011',
    name: '纳米香蕉 Pro',
    category: 'image',
    vendor: '大厂直供',
    description:
      '旗舰级专业图像模型，公认当前图像内文字渲染最强，多语言海报、Logo、信息图与复杂排版一次成型。原生最高4K输出，10种画面比例，单次最多14张参考图（人物最多5张、物体最多6张），人物与品牌一致性保持出色。支持对话式多轮编辑（换背景、调光影、改镜头与景深、局部重绘）、思考模式与联网搜索实时信息生图，适合专业海报、包装设计、单反高清真人写真、产品Mockup与高精度商业交付。',
    rating: 100,
    badge: 'NEW',
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-012',
    name: '纳米香蕉 2',
    category: 'image',
    vendor: '大厂直供',
    description:
      '高速图像模型，本系列 Pro 版的高效版本，画质接近旗舰而速度与成本大幅优化，官方盲测中综合偏好与视觉质量甚至反超Pro。支持最高4K输出、最多14张参考图、512px快速预览，新增1:4/4:1/1:8/8:1超宽比例，独家支持图片搜索接地与联网搜索生图，适合电商素材、社媒图片等大批量快速出图场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-013',
    name: '即梦 5.0 Pro',
    category: 'image',
    vendor: '字节跳动',
    description:
      '字节跳动即梦 5.0 Pro 旗舰图像模型，画质与细节全面升级：更强的空间关系理解与创作意图还原，支持最多10张参考图的多图融合、精准局部编辑与风格迁移，提供 1K/2K 双档分辨率输出，适合电商海报、品牌视觉与高品质人像等对画质要求高的场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-014',
    name: '纳米香蕉 Pro Token版',
    category: 'image',
    vendor: '大厂直供',
    description:
      '纳米香蕉 Pro Token版：官方直连通道，旗舰级专业图像模型，图像内文字渲染公认全球最强。原生最高4K输出，最多14张参考图（人物5张、物体6张），人物与品牌一致性保持出色；支持对话式多轮编辑、光影镜头景深控制、思考模式与联网搜索实时信息生图。官转链路直连稳定、响应更快，适合专业海报、包装、Logo与高精度商业设计交付。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-015',
    name: '纳米香蕉 2 Token版',
    category: 'image',
    vendor: '大厂直供',
    description:
      '纳米香蕉 2 Token版：官方直连通道，高速图像模型，画质接近旗舰而速度与价格减半，官方盲测综合偏好甚至反超Pro。支持最高4K输出、最多14张参考图、512px秒级预览与1:4/8:1等超宽比例，独家支持联网搜索/图片搜索接地与思考等级控制。官转链路稳定直连、秒级出图，适合电商、社媒素材大批量快速生产。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-016',
    name: 'Midjourney',
    category: 'image',
    vendor: 'MidJourney',
    description:
      '全球最具艺术性的AI图像生成平台，最新V8.1版本速度较早期提升4~5倍，支持原生2K高清输出。以电影级审美著称，光影、构图与色彩浑然一体，擅长概念艺术、游戏美术、角色设计、时尚视觉与奇幻场景。支持任意自定义画面比例（最宽14:1）、风格参考sref（提取参考图色彩材质氛围）与全能参考oref（人物/物体跨图一致），是海报、插画与氛围图创作的首选。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-017',
    name: 'VIDU Iamge 2',
    category: 'image',
    vendor: 'vidu',
    description:
      '生数科技 VIDU Iamge 2 官方图像模型，主打多图参考与主体一致性：最多7张参考图，人物、服装、道具、场景跨图保持一致，天生适合IP角色连续创作与系列化内容生产。支持文生图、参考生图与图片编辑（增删物体、换服装、调光照构图）三种模式，1K/2K/3K画质可选，多种画幅自由调节，是电商产品图、广告素材与角色IP批量生产的得力干将。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-018',
    name: '即梦 5.0',
    category: 'image',
    vendor: '字节跳动',
    description:
      '字节跳动新一代即梦 5.0 图像模型，核心升级是“深度思考”与“联网搜索生图”：能理解复杂空间关系与创作意图，可实时检索天气、票房、金价等信息直接生成数据海报与信息图。支持最高3K输出与多图融合，模糊指令下也能精准局部编辑、主体替换与风格迁移，编辑区域外画面保持不变，适合热点海报、信息可视化与复杂图文设计。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-019',
    name: '万相 2.7 图像',
    category: 'image',
    vendor: '阿里巴巴',
    description:
      '阿里万相 2.7 图像模型，生成与编辑一体的全能选手：文生图、图像编辑、多图参考（最多9张）、文生组图/图生组图（连续输出最多12张）全部打通，Pro档文生图最高支持4K。文字渲染大幅升级，支持约12种语言、长段落、表格与数学公式的印刷级排版；内置思考增强模式提升复杂指令理解，还支持框选交互编辑与品牌色控制，官方盲测文字渲染与写实度接近业界旗舰图像模型，适合海报、电商与角色一致性故事板等专业设计流程。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-020',
    name: '即梦 4.5',
    category: 'image',
    vendor: '字节跳动',
    description:
      '字节跳动即梦 4.5图像模型，支持最高4K超清输出。强项是高密度文字渲染与排版设计，中文海报、品牌KV、Logo与小字号说明文字表现出色；多图编辑的主体识别与一致性大幅提升，参考图细节保留精准，人像肤色与面部细节自然。支持文生图、单图/多图编辑与组图连续输出，适合电商商品图、广告海报、人像精修等商业设计场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-021',
    name: '可灵-V3-Omni',
    category: 'image',
    vendor: '快手',
    description:
      '快手可灵-V3-Omni 旗舰图像模型，支持最高4K超清输出与“图片系列模式”——一次生成2~9张角色、场景、风格连贯的系列图，天生适合分镜与连续叙事。参考图与参考主体合计最多10个，多图融合与主体一致性表现强悍，画面质感、材质纹理与电影化构图突出，适合IP多场景创作、影视分镜、高清海报与品牌视觉资产的专业生产。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-022',
    name: '千问-image-max',
    category: 'image',
    vendor: '阿里巴巴',
    description:
      '阿里千问-image-max 图像模型，中文文字渲染是其最强王牌——多行段落、对联、店铺招牌、书法、PPT页面与图文混排均能精准生成，中文图内文字表现业界顶尖。支持文生图与图像编辑双模式：编辑模式最多3张参考图融合，可精确修改图内文字、增删移动物体、改变人物姿态、迁移风格，同时保持原图语义与外观一致，适合中文海报、广告宣传页与图片文字精修。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-023',
    name: '万相 2.6 图像',
    category: 'image',
    vendor: '阿里巴巴',
    description:
      '阿里万相 2.6 图像模型，主打图像编辑与多图参考融合，中文语义理解业界领先。支持最多4张参考图，可实现“参考图1的风格+参考图2的背景”式自由组合；支持风格迁移、主体一致性生成、图内文字替换与框选区域编辑，编辑模式最高2K输出，还支持图文混排生成，适合商品图精修、人物风格化与保留主体特征的二次创作。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'image-024',
    name: '可灵-V3',
    category: 'image',
    vendor: '快手',
    description:
      '快手可灵-V3 图像生成模型，支持文生图与单图参考图生图两种模式，1K标清/2K高清可选，单次最多输出9张，光影质感与细节表现力全面升级。定位快速出图与高性价比迭代，适合概念草图、普通海报、社媒图片与单主体商品图等日常创作场景。',
    rating: 100,
    badge: null,
    guide:
      '推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；参考图数量与条件参数以本型号表单为准。',
    source: 'evidence/image-research.json',
  },
  {
    id: 'audio-001',
    name: 'Suno 音乐生成 6',
    category: 'audio',
    vendor: 'Suno',
    description:
      '提供 V6 / V6 Wild / V6 Mini 三个版本，输入歌词与风格描述即可生成完整人声歌曲或纯音乐，一次生成 2 首供挑选',
    rating: 98,
    badge: 'NEW',
    guide:
      '音乐模型可用歌词与风格描述；语音模型需选择音色，克隆模型需上传复刻音频。',
    source: 'media-audio-supplement.json; media.json',
  },
  {
    id: 'audio-002',
    name: '海螺 语音克隆 2.8',
    category: 'audio',
    vendor: 'MiniMax',
    description:
      '支持上传音频复刻你的专属音色，首次激活后永久有效。提供 HD 高清和 Turbo 极速两种合成质量，支持语速、语调、情绪、音效等精细调节，适用于有声读物、配音、播客等场景',
    rating: 100,
    badge: 'NEW',
    guide:
      '音乐模型可用歌词与风格描述；语音模型需选择音色，克隆模型需上传复刻音频。',
    source: 'media-audio-supplement.json; media.json',
  },
  {
    id: 'audio-003',
    name: 'Suno 音乐生成 4.5',
    category: 'audio',
    vendor: 'Suno',
    description:
      '输入歌词与风格描述即可生成完整人声歌曲，支持纯音乐、续写、卡拉OK 字幕。最长 4 分钟、最快 80 秒成曲',
    rating: 100,
    badge: 'NEW',
    guide:
      '音乐模型可用歌词与风格描述；语音模型需选择音色，克隆模型需上传复刻音频。',
    source: 'media-audio-supplement.json; media.json',
  },
  {
    id: 'audio-004',
    name: '海螺 音乐生成 2.5+',
    category: 'audio',
    vendor: 'MiniMax',
    description:
      '支持歌曲生成和纯音乐生成两种模式。歌曲模式下输入歌词和风格描述生成完整歌曲；纯音乐模式下仅需风格描述即可生成无人声的纯器乐音乐。支持 AI 歌词创作、14+ 曲式结构标签精准控制、多风格混合，带来专业级编曲混音',
    rating: 92,
    badge: null,
    guide:
      '音乐模型可用歌词与风格描述；语音模型需选择音色，克隆模型需上传复刻音频。',
    source: 'media-audio-supplement.json; media.json',
  },
  {
    id: 'audio-005',
    name: '豆包 语音合成 2.0',
    category: 'audio',
    vendor: '字节跳动',
    description:
      '支持上百种精品音色，支持多情感、多语种、长文本合成（最大10万字符），音质自然流畅',
    rating: 100,
    badge: null,
    guide:
      '音乐模型可用歌词与风格描述；语音模型需选择音色，克隆模型需上传复刻音频。',
    source: 'media-audio-supplement.json; media.json',
  },
  {
    id: 'audio-006',
    name: '海螺 音乐生成 2.5',
    category: 'audio',
    vendor: 'MiniMax',
    description:
      '输入歌词和风格描述即可生成完整歌曲。支持 AI 歌词创作、14+ 曲式结构标签精准控制、多风格混合（流行/摇滚/电子/古典/爵士等），带来高保真真人声演唱和专业级编曲混音',
    rating: 83,
    badge: null,
    guide:
      '音乐模型可用歌词与风格描述；语音模型需选择音色，克隆模型需上传复刻音频。',
    source: 'media-audio-supplement.json; media.json',
  },
  {
    id: 'video-001',
    name: 'SD 2.0 按次',
    category: 'video',
    vendor: '字节跳动',
    description:
      '字节跳动 SD 2.0 按次（参考生模式）：上传 0~9 张参考图，模型融合人物、场景与构图生成新视频；一口价按条扣费，与时长无关；快速 / 标准两档速度版本，720p 高清，4~15 秒时长，五种画幅，自动生成有声视频。生成失败自动退款。',
    rating: 98,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-002',
    name: 'SD 2.5 满血版 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 满血版 按秒 100% SD 2.5 满血版 按秒：能力、素材、画质与按 token 版完全一致，价格按「时长秒数 × 档位单价」下单即扣清、不多退少补，预算一目了然；带参考视频时 MC-S 线路按「时长秒数 × 档位单价 × 1.5」计、参考视频不另收，官方特惠线路按含视频档位单价并另收参考视频费（参考视频不足成片时长 2/3 的按 2/3 计）。需明确选择视频时长（4～30 秒）。上传真人照片、真人视频无需人像认证。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-003',
    name: '可灵-V4-video',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-V4-video 100% 快手出品的 可灵-V4-video 视频生成模型，一张卡包含文生视频与多模态参考生：可上传最多10张参考图、5段参考视频，AI融合角色、服装、动作与运镜生成视频。支持 720p/1080p、3～30 秒自由时长、21:9 电影宽屏，长镜头叙事与主体一致性全面升级。按秒计费，下单即扣清。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-004',
    name: 'SD 2.5 按次',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 按次 字节跳动 SD 2.5 按次：文生 / 参考生两种模式，参考生上传 1~9 张参考图融合人物、场景与构图；一口价按条扣费，与时长无关；720p 高清，5~30 秒时长，三种画幅，自动生成有声视频。生成失败自动退款。',
    rating: null,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-005',
    name: 'Vega Video 1.5',
    category: 'video',
    vendor: '腾讯',
    description:
      'Vega Video 1.5 99% 腾讯 WAND 出品的 Vega Video 1.5 视频生成模型，本系列新一代，含 lite / pro 两个版本：支持文生视频、首尾帧与多模态参考生（参考图最多 9 张、参考视频最多 3 段），480P～4K、4～15 秒、21:9 到 9:16 七种画幅，画面质感与动态表现全面升级。按秒计费，下单即扣清。',
    rating: 99,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-006',
    name: 'SD 2.5 Flash',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 Flash 100% SD 2.5 Flash 是本系列的轻快版：文生 / 首尾帧 / 参考生一个模型全包，上传真人照片、真人视频无需人像认证。支持 4～30 秒长视频、口述编辑 / 延长视频，输出 480p / 720p，出片更快、价格更低，视频自带声音、无水印。开放 API 同时支持本站格式与火山方舟官方格式。',
    rating: 100,
    badge: 'NEW',
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-007',
    name: '可灵-V4-flash',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-V4-flash 94% 快手出品的 可灵-V4-flash 极速视频生成模型，一张卡包含文生视频、首帧图生视频与参考视频生成：上传 1 张图作首帧，或上传 1 段参考视频借鉴动作与运镜。720p 出片，3～20 秒自由时长，支持 21:9 宽屏与自适应画幅，出片快、价格更低。按秒计费，下单即扣清。',
    rating: 100,
    badge: 'NEW',
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-008',
    name: 'Vega Video 1.0',
    category: 'video',
    vendor: '腾讯',
    description:
      'Vega Video 1.0 99% 腾讯 WAND 出品的 Vega Video 1.0 视频生成模型，一张卡含 lite / pro / fast / mini 四个版本：支持文生视频、首尾帧与多模态参考生（参考图最多 9 张、参考视频最多 3 段），480P～4K、4～15 秒、21:9 到 9:16 七种画幅。按秒计费，下单即扣清。',
    rating: 99,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-009',
    name: 'SD 2.5 满血版',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 满血版 100% SD 2.5 满血版 全形态一体：文生 / 首尾帧 / 参考生（最多 30 图 / 10 视频 / 10 音频，支持仅传音频）一个模型全包，上传真人照片、真人视频无需人像认证。支持 4～30 秒长视频、口述编辑 / 延长视频、联网搜索，输出 480p～1080p，视频自带声音、无水印。开放 API 同时支持本站格式与火山方舟官方格式。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-010',
    name: 'Vidu Q4 Preview',
    category: 'video',
    vendor: 'vidu',
    description:
      'Vidu Q4 Preview 100% Vidu Q4 Preview 新一代视频模型抢先体验版，一张卡两种玩法：参考生（默认）上传 1-15 张参考图生成主体一致的视频，可另附最多 3 段 mp3 参考音频，支持 16:9/9:16/1:1/4:3/3:4 五种比例；首帧模式上传 1 张图作为首帧，成片比例自动跟随图片。音视频同步直出，支持 540P/720P/1080P/2K/4K 与 3-16 秒时长，按秒计费；2K/4K 输出为 H.265 编码。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-011',
    name: 'SD 2.0 参考生',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 参考生 100% 字节跳动即梦团队推出的旗舰级视频生成模型 SD 2.0 参考生，支持多图参考生视频，上传 1~9 张参考图，模型智能融合风格、元素和构图生成新视频。自动生成有声视频，4~15秒灵活时长，标准/快速双版本可选。按官方 Token 计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-012',
    name: 'MiniMax H3',
    category: 'video',
    vendor: 'MiniMax',
    description:
      'MiniMax H3 100% MiniMax H3 全形态一体：文生 / 首尾帧 / 参考生 / 全能参考（图+视频+音频）一个模型全包，直出 2K 有声视频，4～15 秒灵活时长。按秒计费、下单即扣清。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-013',
    name: 'SD 2.0 满血版',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 满血版 100% SD 2.0 满血版 全形态一体：文生 / 首尾帧 / 参考生（图、视频、音频参考）一个模型全包，上传真人照片、真人视频无需人像认证。标准 / 快速 / Mini 三档速度版本，输出 480p～4K，视频自带声音、无水印。开放 API 同时支持本站格式与火山方舟官方格式。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-014',
    name: 'SD 2.0 满血版 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 满血版 按秒 100% SD 2.0 满血版 按秒：能力、素材、画质与按 token 版完全一致，价格按「时长秒数 × 档位单价」下单即扣清、不多退少补，预算一目了然；带参考视频时 MC-S 线路按「时长秒数 × 档位单价 × 1.5」计、参考视频不另收，官方特惠线路按含视频档位单价并另收参考视频费（参考视频不足成片时长 2/3 的按 2/3 计）。需明确选择视频时长（4～15 秒）。上传真人照片、真人视频无需人像认证。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-015',
    name: '海螺 H3 参考生',
    category: 'video',
    vendor: 'MiniMax',
    description:
      '海螺 H3 参考生 100% MiniMax 海螺 H3 参考生视频：上传 1~9 张参考图，模型智能融合主体、风格与构图生成 2K 有声视频。前 5 张图片免费、超出按张计费；必须上传至少 1 张参考图，不支持纯文字生成。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-016',
    name: '可灵-Omni 参考生',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-Omni 参考生 100% 可灵-Omni 参考生，支持纯文生视频或上传1-7张参考图片，AI参考图片风格/内容智能分镜生成有声视频，标准/高品质双模式，5-15秒。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-017',
    name: '万相3.0 全能参考',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相3.0 全能参考 97% 阿里云万相3.0 全能参考模型：图片、视频、音频与文字任意组合参考，角色/物品/场景/声音随意抽取复刻，生成最长30秒的1080P有声视频（成片+参考视频合计≤30秒）。',
    rating: 98,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-018',
    name: 'SD 2.5 全能参考 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 全能参考 按秒 99% 字节跳动新一代旗舰 SD 2.5 全能参考 按秒：单次最多 50 个参考素材（30 图 + 10 视频 + 10 音频，至少 1 个），30 秒连贯直出。按秒计费价格透明：带参考视频时，MC-S 线路整单按「成片秒数 × 每秒单价 × 1.5」计、参考视频不另收；官方特惠线路按含视频每秒价，另按参考视频时长收参考视频费（不足成片时长 2/3 的按 2/3 计）。生成失败自动退款。',
    rating: 94,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-019',
    name: 'SD 2.5 参考生',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 参考生 100% 字节跳动即梦团队新一代旗舰视频生成模型 SD 2.5 参考生：上传 1~30 张参考图，模型智能融合角色、风格、元素与构图生成新视频，支持 4~30 秒有声视频，画面质感接近实拍影视级。按官方 Token 计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-020',
    name: '万相 3.0',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相 3.0 100% 阿里云万相 3.0 全形态一体：文生 / 首尾帧 / 参考生（图、PPT/PDF/Word 文档、网页链接）/ 全能参考（图+视频+音频）一个模型全包。标准 / 高速双版本，最长 30 秒、最高 1080P，视频自带声音。按秒计费，下单即扣清。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-021',
    name: '海螺 H3 首尾帧',
    category: 'video',
    vendor: 'MiniMax',
    description:
      '海螺 H3 首尾帧 100% MiniMax 海螺 H3 首尾帧 图生视频：上传首帧或首尾帧图片，配合描述词生成 2K 有声视频。比例自动贴合输入图片，4~15 秒灵活时长，按秒计费；必须上传至少 1 张图片，不支持纯文字生成。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-022',
    name: '海螺 H3 全能参考',
    category: 'video',
    vendor: 'MiniMax',
    description:
      '海螺 H3 全能参考 100% MiniMax 海螺 H3 全能参考：文本+图片+视频+音频任意组合参考生成 2K 有声视频（至少需 1 张图片或 1 个参考视频，不支持纯文字/纯音频）。参考视频按其时长额外按秒计费、音频免费、图片前 5 张免费超出按张计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-023',
    name: 'SD 2.0 全能参考',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 全能参考 100% 字节跳动即梦团队推出的旗舰级多模态参考视频生成模型 SD 2.0 全能参考，支持文本+图片+视频+音频任意组合参考输入（至少需 1 图或 1 视），智能融合多种素材生成高质量有声视频。输出支持 480p / 720p / 1080p，按官方 Token 按输出分辨率与是否含参考视频分档计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-024',
    name: '可灵-数字人',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-数字人 100% 可灵-数字人模型，通过上传数字人参考图和音频文件，让图片中的人物开口说话。支持std标准模式和pro高品质模式，可定义数字人动作、情绪及运镜等。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-025',
    name: '海螺 H3 文生视频',
    category: 'video',
    vendor: 'MiniMax',
    description:
      '海螺 H3 文生视频 100% MiniMax 海螺 H3 文生视频：新一代视频生成模型，纯文字描述直出 2K 有声视频，动作自然、物理真实。支持 4~15 秒灵活时长与六种画面比例，按秒计费；建议先出 768P 试稿，满意后在成片上一键升级 2K（仅补差价）。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-026',
    name: 'SD 2.0 全能参考 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 全能参考 按秒 99% 字节跳动 SD 2.0 全能参考 按秒：文本 + 图片 + 视频 + 音频任意组合参考（至少 1 图或 1 视频，最多 9 图 + 3 视频 + 3 音频）。按秒计费价格透明：带参考视频时，MC-S 线路整单按「成片秒数 × 每秒单价 × 1.5」计、参考视频不另收；官方特惠线路按含视频每秒价，另按参考视频时长收参考视频费（不足成片时长 2/3 的按 2/3 计）。480p / 720p / 1080p 三档分辨率，生成失败自动退款。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-027',
    name: 'SD 2.5 参考生 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 参考生 按秒 100% 字节跳动新一代旗舰 SD 2.5 参考生 按秒：上传 1~30 张参考图，模型智能融合角色、风格、元素与构图生成新视频；按秒结算价格透明，4~30 秒灵活时长，30 秒长叙事一镜到底，480p / 720p / 1080p 三档分辨率，自动生成有声视频。生成失败自动退款。',
    rating: 94,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-028',
    name: 'SD 2.0 参考生 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 参考生 按秒 99% 字节跳动 SD 2.0 参考生 按秒：上传 1~9 张参考图，模型智能融合风格、元素和构图生成新视频；按秒结算价格透明，Mini / 快速 / 标准 三档速度版本，480p / 720p / 1080p / 4K 四档分辨率（Mini、快速版仅 480p / 720p），4~15 秒灵活时长，自动生成有声视频。生成失败自动退款。',
    rating: 96,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-029',
    name: '快乐马-参考生',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '快乐马-参考生 100% 阿里百炼 快乐马-参考生（R2V）：可把多张参考图中的角色/物件融合进同一段短片。支持 720P/1080P、约 3–15 秒、多种画面比例（如 16:9、9:16）。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-030',
    name: '视频超分',
    category: 'video',
    vendor: '大厂直供',
    description:
      '视频超分 100% 通用视频超分与画质增强：上传任意视频（最高 2K 输入），一键提升到 720P～8K，可选智能插帧到 60/120fps，自动完成画面增强、锐化与色彩优化。按视频时长 × 所选档位计费，适合 AI 生成视频、短剧、UGC 短视频与老片修复。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-031',
    name: 'SD 2.5 文生',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 文生 100% 字节跳动即梦团队新一代旗舰视频生成模型 SD 2.5 文生，纯文本直出 4~30 秒连贯有声视频，支持 30 秒长叙事一镜到底，原生支持 11 种语言提示词与配音，画面质感接近实拍影视级。按官方 Token 计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-032',
    name: 'SD 2.5 全能参考',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 全能参考 98% 字节跳动即梦团队新一代旗舰多模态参考视频生成模型 SD 2.5 全能参考，单次最多 50 个参考素材（30 图 + 10 视频 + 10 音频），支持仅用音频生成视频，口述即可编辑/延长视频，30 秒连贯直出。按官方 Token 按是否含参考视频分档计费。',
    rating: 99,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-033',
    name: '可灵-V3-video',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-V3-video 100% 快手可灵-V3-video 视频生成模型，支持文生视频和图生视频，支持首尾帧控制，标准/高品质双模式，5-15秒有声视频，画质和运动表现全面升级。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-034',
    name: 'SD 2.0 首尾帧',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 首尾帧 100% 字节跳动即梦团队推出的旗舰级视频生成模型 SD 2.0 首尾帧，全球第一梯队超级多模态视频生成。支持文生视频、首帧图生视频、首尾帧三种模式，自动生成有声视频，4~15秒灵活时长，标准/快速双版本可选。按官方 Token 计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-035',
    name: 'Vidu Q3',
    category: 'video',
    vendor: 'vidu',
    description:
      'Vidu Q3 100% 本系列视频生成模型，支持文生视频、首帧图生视频、首尾帧过渡视频三种模式。内置音视频同步直出能力，生成的视频自带台词和音效。提供快速(turbo)和高质量(pro)两种版本，最长支持16秒视频生成。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-036',
    name: 'Vidu Q3 Turbo 参考生',
    category: 'video',
    vendor: 'vidu',
    description:
      'Vidu Q3 Turbo 参考生 Vidu Q3 Turbo 参考生极速视频模型，上传 1-7 张参考图，AI 以图中主体为参考生成主体一致的有声视频；不传图则走文生兜底。音视频同步直出，支持 540P/720P/1080P 与 1-16 秒时长，按秒计费，又快又省、主体一致性优秀，特别适合漫剧与 IP 形象创作。',
    rating: null,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-037',
    name: '万相3.0 文生视频',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相3.0 文生视频 95% 阿里云万相3.0 文生视频模型，纯文字直出最长30秒的1080P有声视频，支持智能时长（模型按叙事自动定长）与2-30秒任意秒数，提供标准版与高速版双档位。',
    rating: 95,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-038',
    name: 'SD 2.0 首尾帧 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.0 首尾帧 按秒 99% 本系列的按秒计费分支，价格透明一眼见底、按秒结算不猜 token。支持文生视频、首帧图生视频、首尾帧三种模式，Mini / 快速 / 标准 三档速度版本，480p / 720p / 1080p / 4K 四档分辩率（Mini、快速版仅 480p / 720p），4~15 秒灵活时长，自动生成有声视频。生成失败自动退款。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-039',
    name: 'Vidu Q3 Drama',
    category: 'video',
    vendor: 'vidu',
    description:
      'Vidu Q3 Drama 94% Vidu Q3 Drama 影视级剧情视频模型，专为精品短剧与 AI 漫剧打造。上传1-7张参考图片，AI 以图中主体为参考，生成主体一致、人物站位与对话精准、镜头叙事更强的有声剧情视频，音画同出。图片为必传。',
    rating: 94,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-040',
    name: '万相3.0 参考生',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相3.0 参考生 97% 阿里云万相3.0 参考生视频模型：文字直出，或用最多10张参考图定妝定景；还能上传PPT/PDF/Word文档或网页链接，一键把图文内容转成最长30秒的1080P有声讲解视频。',
    rating: 97,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-041',
    name: '可灵-Omni 视频参考',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-Omni 视频参考 100% 可灵-Omni 视频参考，上传参考视频 + 可选0-4张参考图，支持视频参考（参考运镜/风格生新视频）和视频编辑（指令修改原视频）两种玩法，按秒计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-042',
    name: '快乐马-视频编辑',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '快乐马-视频编辑 99% 阿里百炼 快乐马-视频编辑：以一段已有视频为主线，可选用参考图锚定物体或人物外形，再配合自然语言完成风格迁移、换装、局部改写等；支持 720P/1080P，成片时长与原片相关。⚠️ 特殊计费：按「输入视频时长 + 输出视频时长」合计扣费，例如输入6秒+输出8秒=按14秒计，与常规仅按输出时长计费的视频模型不同，下单前请留意。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-043',
    name: '海螺 H3 Max 首尾帧',
    category: 'video',
    vendor: 'MiniMax',
    description:
      '海螺 H3 Max 首尾帧 99% MiniMax 海螺 H3 Max 首尾帧 图生视频极速版：上传首帧或首尾两帧图片，配合描述词快速生成 480P / 768P 有声视频。比例自动贴合输入图片，5~15 秒灵活时长，按秒计费；必须上传至少 1 张图片，不支持纯文字生成。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-044',
    name: '海螺 H3 Max 文生视频',
    category: 'video',
    vendor: 'MiniMax',
    description:
      '海螺 H3 Max 文生视频 100% MiniMax 海螺 H3 Max 文生视频：极速视频生成模型，出片速度大幅快于本系列标准版。纯文字描述直出 480P / 768P 有声视频，动作自然、物理真实。支持 5~15 秒灵活时长与六种画面比例，按秒计费；480P 单价最低，适合快速试稿与批量出片。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-045',
    name: '可灵-动作控制 V3',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-动作控制 V3 94% 可灵-动作控制 V3模型，基于新一代引擎升级，通过上传参考图像和动作视频，让图片中的人物按照视频中的动作运动。支持std标准模式和pro高品质模式，可选择保留视频原声，人物朝向可与图片或视频一致。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-046',
    name: 'SD 2.5 首尾帧 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 首尾帧 按秒 100% 字节跳动新一代旗舰 SD 2.5 首尾帧 按秒：上传 1 张首帧或首尾 2 张图 + 描述词，生成 4~30 秒有声视频；按秒结算价格透明，480p / 720p / 1080p 三档分辨率，画面质感接近实拍影视级。生成失败自动退款。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-047',
    name: 'Pix V6 首尾帧',
    category: 'video',
    vendor: 'PixVerse',
    description:
      'Pix V6 首尾帧 99% Pix V6 首尾帧：多模态视频生成，支持文生视频、图生视频、首尾帧三种模式。不传图=文生视频，1张图=首帧生视频，2张图=首尾帧，自动生成有声视频，支持360P-1080P分辨率，3-15秒。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-048',
    name: 'MiniMax H3 Max',
    category: 'video',
    vendor: 'MiniMax',
    description:
      'MiniMax H3 Max 98% MiniMax H3 Max 极速版一体：文生 / 首尾帧一张卡全包，出片速度大幅快于本系列标准版，直出 480P / 768P 有声视频，5～15 秒灵活时长。按秒计费、下单即扣清；480P 单价最低，适合快速试稿与批量出片。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-049',
    name: 'VIDU-音乐MV',
    category: 'video',
    vendor: 'vidu',
    description:
      'VIDU-音乐MV VIDU-音乐MV：上传 1～7 张人物/风格参考图 + 1 个音频（首尾合成1～180秒）即可生成一条有叙事、有画面的 MV，支持 540p/720p/1080p 多画幅 + 可选对口型 + 自动字幕，按实际成片秒数计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-050',
    name: '可灵-动作控制',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-动作控制 98% 可灵-动作控制模型，通过上传参考图像和动作视频，让图片中的人物按照视频中的动作运动。支持std标准模式和pro高品质模式，可选择保留视频原声，人物朝向可与图片或视频一致。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-051',
    name: 'SD 2.5 首尾帧',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 首尾帧 100% 字节跳动即梦团队新一代旗舰视频生成模型 SD 2.5 首尾帧：上传 1 张首帧或首尾 2 张图 + 描述词，生成 4~30 秒有声视频，输出比例自动跟随首帧图，画面质感接近实拍影视级。按官方 Token 计费。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-052',
    name: '可灵-Omni 首尾帧',
    category: 'video',
    vendor: '快手',
    description:
      '可灵-Omni 首尾帧 100% 可灵-Omni 首尾帧，上传1张图作为首帧，或2张图作为首帧+尾帧，AI智能分镜生成有声视频，支持标准/高品质双模式，5-15秒。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-053',
    name: '快乐马1.1-参考生',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '快乐马1.1-参考生 100% 阿里百炼 快乐马1.1-参考生（R2V）：可把多张参考图中的角色/物件融合进同一段短片。支持 720P/1080P、约 3–15 秒、多种画面比例（如 16:9、9:16）。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-054',
    name: '快乐马1.1-文生视频',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '快乐马1.1-文生视频 100% 阿里百炼 快乐马1.1-文生视频：纯文本描述即可生成运动连贯、光影自然的短视频；支持 720P/1080P、3–15 秒多档时长，5 种宽高比自由选择。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-055',
    name: '万相-视频换人',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相-视频换人 93% 万相-视频换人模型，上传一张人物图片和一段参考视频，AI将视频中的人物替换为图片中的人物，支持标准模式和专业模式。无需输入提示词。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-056',
    name: '万相3.0 首尾帧',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相3.0 首尾帧 98% 阿里云万相3.0 首尾帧图生视频模型，上传1张图作首帧、2张图作首尾帧过渡，生成最长30秒的1080P有声视频；支持智能时长与2-30秒自定义，标准版/高速版可选。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-057',
    name: '万相 2.6 参考生',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相 2.6 参考生 97% 万相 2.6 参考生官方版视频模型，支持上传参考图片提取角色形象，生成单角色或多角色互动视频。提供快速和高质量两档画质，支持720P/1080P分辨率，最长可生成10秒视频。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-058',
    name: 'SD 2.5 文生 按秒',
    category: 'video',
    vendor: '字节跳动',
    description:
      'SD 2.5 文生 按秒 100% 字节跳动新一代旗舰 SD 2.5 文生 按秒：纯文本直出 4~30 秒连贯有声视频，30 秒长叙事一镜到底；按秒结算价格透明，480p / 720p / 1080p 三档分辨率，画面质感接近实拍影视级。生成失败自动退款。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-059',
    name: 'Vidu Q3 Turbo',
    category: 'video',
    vendor: 'vidu',
    description:
      'Vidu Q3 Turbo Vidu Q3 Turbo 极速有声视频模型，上传 1 张图走首帧图生视频、2 张图走首尾帧过渡，音视频同步直出、台词音效一键生成。支持 540P/720P/1080P 与 1-16 秒时长，按秒计费，又快又省，是批量出片与快速验证创意的首选。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-060',
    name: '快乐马-文生视频',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '快乐马-文生视频 100% 阿里百炼 快乐马-文生视频：纯文本描述即可生成运动连贯、光影自然的短视频；支持 720P/1080P、3–15 秒多档时长，5 种宽高比自由选择。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-061',
    name: '快乐马-首帧',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '快乐马-首帧 100% 阿里百炼 快乐马-首帧（图生视频）：以单张图片作首帧与视觉锚点，结合提示词生成运动连贯、光影自然的短视频；仅支持带图生成。支持 720P/1080P、3–15 秒多档时长，画幅随首帧自适应。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-062',
    name: '万相 2.7 首尾帧',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相 2.7 首尾帧 98% 万相 2.7 首尾帧：阿里云旗舰图生视频模型，支持首帧/首尾帧两种模式。上传1张图片自动走首帧生视频，上传2张图片自动走首尾帧生视频。支持720P/1080P分辨率，最长15秒视频生成。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-063',
    name: 'Pix C1 参考生',
    category: 'video',
    vendor: 'PixVerse',
    description:
      'Pix C1 参考生 98% Pix C1 参考生：视频生成模型，专为打斗、法术特效及高速运动等动态场景优化。支持文生视频和参考生两种模式，不传图自动走文生，传图自动走参考生（最多7张），自动生成有声视频，支持360P-1080P分辨率，1-15秒。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-064',
    name: 'Pix C1 首尾帧',
    category: 'video',
    vendor: 'PixVerse',
    description:
      'Pix C1 首尾帧 97% Pix C1 首尾帧：视频生成模型，专为打斗、法术特效及高速运动等动态场景优化。支持首帧生视频和首尾帧两种模式，自动生成有声视频，支持360P-1080P分辨率，1-15秒。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-065',
    name: 'Vidu Q3 参考生',
    category: 'video',
    vendor: 'vidu',
    description:
      'Vidu Q3 参考生 100% Vidu Q3 参考生视频模型，上传1-7张参考图片，AI以图中主体为参考生成主体一致的有声视频。当前版本为漫剧做了针对优化，支持音画同出，最高1080P分辨率，4-16秒时长可选。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-066',
    name: '万相 2.6 首帧',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相 2.6 首帧 98% 万相 2.6 首帧官方版图生视频模型，支持首帧图片驱动和纯文本生成两种模式，自动生成有声视频。提供快速和高质量两档画质，支持720P/1080P分辨率，最长可生成15秒电影级视频。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-067',
    name: '万相 2.7 参考生',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相 2.7 参考生 95% 万相 2.7 参考生：阿里云旗舰参考生视频模型，支持文本生视频和参考生视频两种模式。纯文本自动走文生视频(t2v)，上传参考图片或视频后自动切换为参考生视频(r2v)。支持720P/1080P分辨率，最长15秒视频生成。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-068',
    name: 'VIDU-解说漫',
    category: 'video',
    vendor: 'vidu',
    description:
      'VIDU-解说漫 80% VIDU-解说漫：以剧本驱动的解说向漫剧视频模型，支持 3–10 个角色/场景/道具参考图与独立角色音色，自带中英 TTS 与对口型。720P/1080P 多画幅可选，按实际成片秒数计费；上游推理时间较长（最长约 10 小时），请耐心等待。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-069',
    name: '快乐马1.1-首帧',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '快乐马1.1-首帧 100% 阿里百炼 快乐马1.1-首帧（图生视频）：以单张图片作首帧与视觉锚点，结合提示词生成运动连贯、光影自然的短视频；仅支持带图生成。支持 720P/1080P、3–15 秒多档时长，画幅随首帧自适应。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-070',
    name: 'Pix V5.6 首尾帧',
    category: 'video',
    vendor: 'PixVerse',
    description:
      'Pix V5.6 首尾帧 97% Pix V5.6 首尾帧：多模态视频生成，支持文生视频、图生视频、首尾帧三种模式。不传图=文生视频，1张图=首帧生视频，2张图=首尾帧，自动生成有声视频，支持360P-1080P分辨率，5-10秒。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-071',
    name: 'Pix V5.6 参考生',
    category: 'video',
    vendor: 'PixVerse',
    description:
      'Pix V5.6 参考生 96% Pix V5.6 参考生视频模型，支持上传1-7张参考图片，AI参考图片中的角色、风格、场景融合生成有声视频。支持360P至1080P分辨率，5-10秒时长可选。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-072',
    name: 'Vidu Q2 参考生',
    category: 'video',
    vendor: 'vidu',
    description:
      'Vidu Q2 参考生 Vidu Q2 参考生视频模型，上传1-7张参考图片，AI以图中主体为参考生成风格一致的高质量视频。提供标准版（细节丰富）和高质量（支持视频参考、视频编辑）两种模式，最高1080P分辨率，5-10秒时长可选。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'video-073',
    name: '万相 2.7 视频续写',
    category: 'video',
    vendor: '阿里巴巴',
    description:
      '万相 2.7 视频续写 93% 阿里云万相 2.7 视频续写模型，支持首段视频续写和首段视频+尾帧续写两种模式。上传视频片段自动续写，可选添加尾帧图片引导视频方向。支持720P/1080P分辨率，最长15秒视频生成。',
    rating: 100,
    badge: null,
    guide:
      '描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，未枚举候选按本地演示配置提供。',
    source: 'media-video-research.json; feature-register.json',
  },
  {
    id: 'chat-001',
    name: '豆包·虚拟陪伴',
    category: 'chat',
    vendor: '字节跳动',
    description:
      '字节跳动豆包·虚拟陪伴原生角色扮演模型，擅长人设保持、剧情演绎与多轮沉浸式互动，支持图片/视频/音频多模态输入与超长上下文。',
    rating: 100,
    badge: 'NEW',
    guide:
      '核心能力：字节跳动豆包·虚拟陪伴原生角色扮演模型，擅长人设保持、剧情演绎与多轮沉浸式互动，支持图片/视频/音频多模态输入与超长上下文。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-002',
    name: 'Kimi K3',
    category: 'chat',
    vendor: '月之暗面',
    description:
      '月之暗面（Moonshot AI）新一代旗舰思考大模型，1M 超长上下文，始终开启深度思考，原生支持图片与视频理解，代码编写、复杂推理与智能体（Agent）能力全面升级。',
    rating: 100,
    badge: 'NEW',
    guide:
      '核心能力：月之暗面（Moonshot AI）新一代旗舰思考大模型，1M 超长上下文，始终开启深度思考，原生支持图片与视频理解，代码编写、复杂推理与智能体（Agent）能力全面升级。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-003',
    name: '混元 4',
    category: 'chat',
    vendor: '腾讯',
    description:
      '腾讯混元 4大模型，中文理解与写作能力出色，正式版支持图片理解，另提供 preview 版可选；适合日常问答、文案创作、代码编写与资料分析。',
    rating: 98,
    badge: 'NEW',
    guide:
      '核心能力：腾讯混元 4大模型，中文理解与写作能力出色，正式版支持图片理解，另提供 preview 版可选；适合日常问答、文案创作、代码编写与资料分析。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-004',
    name: '千问 4 Max',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云千问 4 Max，新一代旗舰大模型，复杂推理、知识问答与专业写作能力全面升级，支持图片、视频与文档理解，并可联网搜索，是追求最强效果的首选。',
    rating: 100,
    badge: 'NEW',
    guide:
      '核心能力：阿里云千问 4 Max，新一代旗舰大模型，复杂推理、知识问答与专业写作能力全面升级，支持图片、视频与文档理解，并可联网搜索，是追求最强效果的首选。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-005',
    name: '混元 4 Flash',
    category: 'chat',
    vendor: '腾讯',
    description:
      '腾讯混元 4 Flash大模型，本系列的轻快版本，响应更快、价格更实惠，中文理解与写作出色，支持图片理解；适合日常问答、文案创作、代码编写与资料分析。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：腾讯混元 4 Flash大模型，本系列的轻快版本，响应更快、价格更实惠，中文理解与写作出色，支持图片理解；适合日常问答、文案创作、代码编写与资料分析。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-006',
    name: 'Kimi K3.1 Pro',
    category: 'chat',
    vendor: '月之暗面',
    description:
      '月之暗面（Moonshot AI）Kimi K3.1 Pro 旗舰思考大模型，始终开启深度思考，支持图片理解，代码编写、复杂推理与智能体（Agent）能力更强；提供标准与高速两档速度可选。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：月之暗面（Moonshot AI）Kimi K3.1 Pro 旗舰思考大模型，始终开启深度思考，支持图片理解，代码编写、复杂推理与智能体（Agent）能力更强；提供标准与高速两档速度可选。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-007',
    name: 'DS-V4.1-Flash',
    category: 'chat',
    vendor: 'DeepSeek',
    description:
      '本系列的轻量化版本，在保持高性价比与高吞吐效率的同时支持图文输入，兼顾百万Token长上下文与工具调用，适合日常对话、看图理解和轻量文本任务。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：本系列的轻量化版本，在保持高性价比与高吞吐效率的同时支持图文输入，兼顾百万Token长上下文与工具调用，适合日常对话、看图理解和轻量文本任务。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-008',
    name: 'MiniMax-M3.1-Flash',
    category: 'chat',
    vendor: 'MiniMax',
    description:
      'MiniMax-M3.1-Flash 是本系列的高速轻量版，延续上一代的代码与 Agent 能力，响应更快、价格更低，支持 1M 超长上下文与图片多模态理解。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：MiniMax-M3.1-Flash 是本系列的高速轻量版，延续上一代的代码与 Agent 能力，响应更快、价格更低，支持 1M 超长上下文与图片多模态理解。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-009',
    name: 'DS-V4-Pro',
    category: 'chat',
    vendor: 'DeepSeek',
    description:
      'DeepSeek 高性能旗舰开源大模型，具备顶尖推理与 Agent 能力，支持超长上下文，适配国产昂腾芯片，性价比极高。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：DeepSeek 高性能旗舰开源大模型，具备顶尖推理与 Agent 能力，支持超长上下文，适配国产昂腾芯片，性价比极高。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-010',
    name: '豆包 Seed 2.1 Pro',
    category: 'chat',
    vendor: '字节跳动',
    description:
      '字节跳动豆包 Seed 2.1 Pro 旗舰大模型，支持超长上下文、深度思考与联网搜索，具备图片 / 视频 / PDF 等多模态理解能力，可同时分析多种类型文件，适合复杂推理、长文档解析与专业问答。',
    rating: 100,
    badge: 'NEW',
    guide:
      '核心能力：字节跳动豆包 Seed 2.1 Pro 旗舰大模型，支持超长上下文、深度思考与联网搜索，具备图片 / 视频 / PDF 等多模态理解能力，可同时分析多种类型文件，适合复杂推理、长文档解析与专业问答。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-011',
    name: '千问 3.8 Max',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.8 Max，本系列最新旗舰之作，在复杂推理、知识问答与专业写作上全面升级，支持超长上下文与联网搜索，具备文档理解能力，是追求最强效果的首选。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.8 Max，本系列最新旗舰之作，在复杂推理、知识问答与专业写作上全面升级，支持超长上下文与联网搜索，具备文档理解能力，是追求最强效果的首选。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-012',
    name: 'GLM-5.3',
    category: 'chat',
    vendor: '智谱AI',
    description:
      '智谱最新旗舰模型 GLM-5.3，复杂软件工程与 Agent 任务能力全面进阶，编程能力较上一代大幅提升、公开编程基准达开源 SOTA；支持 1M 超长上下文与 128K 超长输出，深度思考恒开，具备顶尖代码能力与结构化工具调用，是国产编程与 Agent 工作流的首选。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：智谱最新旗舰模型 GLM-5.3，复杂软件工程与 Agent 任务能力全面进阶，编程能力较上一代大幅提升、公开编程基准达开源 SOTA；支持 1M 超长上下文与 128K 超长输出，深度思考恒开，具备顶尖代码能力与结构化工具调用，是国产编程 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-013',
    name: '豆包 Seed 2.0 Pro',
    category: 'chat',
    vendor: '字节跳动',
    description:
      '字节跳动豆包 Seed 2.0 Pro 旗舰模型，支持 256K 超长上下文、深度思考与联网搜索，具备图片/视频/PDF 多模态理解能力，在复杂推理、代码编程与多模态分析上表现卓越，是全能型智能助手。',
    rating: 98,
    badge: null,
    guide:
      '核心能力：字节跳动豆包 Seed 2.0 Pro 旗舰模型，支持 256K 超长上下文、深度思考与联网搜索，具备图片/视频/PDF 多模态理解能力，在复杂推理、代码编程与多模态分析上表现卓越，是全能型智能助手。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-014',
    name: 'DS-V4-Flash',
    category: 'chat',
    vendor: 'DeepSeek',
    description:
      '本系列的轻量化版本，主打高性价比与高吞吐效率，适合通用对话和基础文本任务，同时支持百万Token长上下文和高效推理。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：本系列的轻量化版本，主打高性价比与高吞吐效率，适合通用对话和基础文本任务，同时支持百万Token长上下文和高效推理。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-015',
    name: 'GLM-5.3 Flash',
    category: 'chat',
    vendor: '智谱AI',
    description:
      '智谱 GLM-5.3 Flash 轻量旗舰模型，继承 GLM-5.3 的编程与 Agent 能力，响应更快、成本更低，支持长上下文、深度思考与工具调用，适合高频对话与轻量开发任务。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：GLM-5.3 Flash 是智谱AI提供的对话模型，支持长上下文、深度思考与工具调用。演示简介按型号名称生成，原站完整介绍未采集。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-016',
    name: 'DS-V4-Flash-Vision-Exp',
    category: 'chat',
    vendor: 'DeepSeek',
    description:
      '深度求索 DS-V4-Flash-Vision-Exp 多模态实验版，在保持 Flash 级高性价比的同时新增图像理解能力，支持百万Token长上下文与工具调用，适合看图对话、长文档理解和多模态 Agent 任务。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：深度求索 DS-V4-Flash-Vision-Exp 多模态实验版，在保持 Flash 级高性价比的同时新增图像理解能力，支持百万Token长上下文与工具调用，适合看图对话、长文档理解和多模态 Agent 任务。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-017',
    name: '千问 3.8 Max 0902',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.8 Max 0902 快照版，在本系列 Max 版基础上强化视觉理解（图片与视频）与深度思考，复杂推理、知识问答与专业写作全面在线，支持超长上下文。',
    rating: 93,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.8 Max 0902 快照版，在本系列 Max 版基础上强化视觉理解（图片与视频）与深度思考，复杂推理、知识问答与专业写作全面在线，支持超长上下文。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-018',
    name: 'DS-V4-Pro-0813',
    category: 'chat',
    vendor: 'DeepSeek',
    description:
      '深度求索 DS-V4-Pro-0813 版本快照，具备顶尖推理与 Agent 能力，支持超长上下文，适合复杂任务与深度分析。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：深度求索 DS-V4-Pro-0813 版本快照，具备顶尖推理与 Agent 能力，支持超长上下文，适合复杂任务与深度分析。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-019',
    name: '豆包 Seed 2.1 Turbo',
    category: 'chat',
    vendor: '字节跳动',
    description:
      '字节跳动豆包 Seed 2.1 Turbo 高速模型，兼顾速度与质量，支持长上下文、深度思考与联网搜索，可分析图片、视频、PDF 文档等多模态内容。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：字节跳动豆包 Seed 2.1 Turbo 高速模型，兼顾速度与质量，支持长上下文、深度思考与联网搜索，可分析图片、视频、PDF 文档等多模态内容。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-020',
    name: '千问 3.8 Flash',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.8 Flash，本系列高性价比快速版，支持图片与文档输入、联网搜索，超长上下文，响应快、成本低，适合高频日常任务。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.8 Flash，本系列高性价比快速版，支持图片与文档输入、联网搜索，超长上下文，响应快、成本低，适合高频日常任务。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-021',
    name: 'Kimi K2.6',
    category: 'chat',
    vendor: '月之暗面',
    description:
      '月之暗面（Moonshot AI）Kimi K2.6 通用思考大模型，具备更强更稳的长程代码编写能力，指令遵循与自我纠错显著提升，高质量完成对话与智能体任务。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：月之暗面（Moonshot AI）Kimi K2.6 通用思考大模型，具备更强更稳的长程代码编写能力，指令遵循与自我纠错显著提升，高质量完成对话与智能体任务。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-022',
    name: '千问 3.7 Plus',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.7 Plus，新一代原生多模态旗舰模型，支持100万Token超长上下文、深度思考与联网搜索，在复杂推理、代码编程与多模态理解上全面升级。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.7 Plus，新一代原生多模态旗舰模型，支持100万Token超长上下文、深度思考与联网搜索，在复杂推理、代码编程与多模态理解上全面升级。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-023',
    name: 'MiniMax-M2.7',
    category: 'chat',
    vendor: 'MiniMax',
    description:
      'MiniMax-M2.7 是 MiniMax 最新旗舰推理模型，在编程、工具调用和搜索、办公等生产力场景都达到或刷新了行业的 SOTA，支持 204K 长上下文和深度思考。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：MiniMax-M2.7 是 MiniMax 最新旗舰推理模型，在编程、工具调用和搜索、办公等生产力场景都达到或刷新了行业的 SOTA，支持 204K 长上下文和深度思考。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-024',
    name: '千问 3.8 Flash Next',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.8 Flash Next 新一代高性价比快速版，原生多模态，支持图片/视频理解、深度思考与联网搜索，响应快、成本低，适合高频日常任务。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：千问 3.8 Flash Next 是阿里巴巴提供的对话模型，支持长上下文、深度思考与工具调用。演示简介按型号名称生成，原站完整介绍未采集。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-025',
    name: '千问 3.6 Plus',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.6 Plus，新一代原生多模态旗舰模型，支持100万Token超长上下文、深度思考与联网搜索，在复杂推理、代码编程与多模态理解上全面升级。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.6 Plus，新一代原生多模态旗舰模型，支持100万Token超长上下文、深度思考与联网搜索，在复杂推理、代码编程与多模态理解上全面升级。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-026',
    name: '千问 3.5 Plus',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.5 Plus，原生多模态旗舰模型，支持100万Token超长上下文、深度思考与联网搜索，具备图片/视频多模态理解能力，在复杂推理、代码编程与结构化输出上表现优异。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.5 Plus，原生多模态旗舰模型，支持100万Token超长上下文、深度思考与联网搜索，具备图片/视频多模态理解能力，在复杂推理、代码编程与结构化输出上表现优异。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-027',
    name: 'mimo-v2.6-pro',
    category: 'chat',
    vendor: '小米',
    description:
      '小米自研 mimo-v2.6-pro 旗舰大模型，支持文本对话与图片理解，具备深度思考与工具调用能力，适配复杂推理与长上下文场景。',
    rating: 82,
    badge: null,
    guide:
      '核心能力：小米自研 mimo-v2.6-pro 旗舰大模型，支持文本对话与图片理解，具备深度思考与工具调用能力，适配复杂推理与长上下文场景。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-028',
    name: 'mimo-v2.5-pro',
    category: 'chat',
    vendor: '小米',
    description:
      '小米自研 mimo-v2.5-pro 旗舰大模型，支持文本对话与文档理解，具备深度思考与工具调用能力，适配复杂推理与长上下文场景。',
    rating: 95,
    badge: null,
    guide:
      '核心能力：小米自研 mimo-v2.5-pro 旗舰大模型，支持文本对话与文档理解，具备深度思考与工具调用能力，适配复杂推理与长上下文场景。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-029',
    name: '千问 3.5 Flash',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.5 Flash，极速多模态模型，支持100万Token超长上下文、深度思考与联网搜索，具备图片/视频多模态理解能力，响应速度快、成本低，适合日常高频使用。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.5 Flash，极速多模态模型，支持100万Token超长上下文、深度思考与联网搜索，具备图片/视频多模态理解能力，响应速度快、成本低，适合日常高频使用。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-030',
    name: 'Step 3.7 Flash',
    category: 'chat',
    vendor: '阶跃星辰',
    description:
      '阶跃星辰（StepFun）Step 3.7 Flash 多模态大模型，主打极速响应与高性价比，具备视觉理解、逻辑推理与知识问答能力，支持长上下文，适合日常对话、文档理解与高频调用场景。',
    rating: 95,
    badge: null,
    guide:
      '核心能力：阶跃星辰（StepFun）Step 3.7 Flash 多模态大模型，主打极速响应与高性价比，具备视觉理解、逻辑推理与知识问答能力，支持长上下文，适合日常对话、文档理解与高频调用场景。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-031',
    name: '豆包 Seed Evolving',
    category: 'chat',
    vendor: '字节跳动',
    description:
      '字节跳动豆包 Seed Evolving 持续进化旗舰模型，自动迭代至最新一代能力，支持超长上下文、深度思考与联网搜索，具备图片/视频/PDF 多模态理解，适合复杂推理、长文档分析与多模态问答。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：字节跳动豆包 Seed Evolving 持续进化旗舰模型，自动迭代至最新一代能力，支持超长上下文、深度思考与联网搜索，具备图片/视频/PDF 多模态理解，适合复杂推理、长文档分析与多模态问答。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-032',
    name: 'Kimi K2.7 Code 高速版',
    category: 'chat',
    vendor: '月之暗面',
    description:
      '月之暗面 Kimi K2.7 Code 高速版，在代码大模型能力基础上主打更快的响应速度与更高吞吐，适合对实时性要求高的编程与智能体场景。',
    rating: 96,
    badge: null,
    guide:
      '核心能力：月之暗面 Kimi K2.7 Code 高速版，在代码大模型能力基础上主打更快的响应速度与更高吞吐，适合对实时性要求高的编程与智能体场景。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-033',
    name: 'DS-V3.2',
    category: 'chat',
    vendor: 'DeepSeek',
    description:
      'DeepSeek DS-V3.2 通用对话模型，兼顾推理质量与响应速度，支持百万级长上下文、深度思考与工具调用，适合日常问答、写作与代码辅助。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：DS-V3.2 是DeepSeek提供的对话模型，支持长上下文、深度思考与工具调用。演示简介按型号名称生成，原站完整介绍未采集。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-034',
    name: 'DS-V4-Flash-0731',
    category: 'chat',
    vendor: 'DeepSeek',
    description:
      '深度求索 DS-V4-Flash-0731 版本快照，主打高性价比与高吞吐效率，适合通用对话和基础文本任务，同时支持百万Token长上下文和高效推理。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：深度求索 DS-V4-Flash-0731 版本快照，主打高性价比与高吞吐效率，适合通用对话和基础文本任务，同时支持百万Token长上下文和高效推理。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-035',
    name: 'Kimi K2.7 Code',
    category: 'chat',
    vendor: '月之暗面',
    description:
      '月之暗面（Moonshot AI）Kimi K2.7 Code 代码大模型，专为编程与智能体（Agent）场景优化，擅长代码生成、补全、重构与多步工具调用，支持超长上下文。',
    rating: 100,
    badge: 'NEW',
    guide:
      '核心能力：月之暗面（Moonshot AI）Kimi K2.7 Code 代码大模型，专为编程与智能体（Agent）场景优化，擅长代码生成、补全、重构与多步工具调用，支持超长上下文。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-036',
    name: 'MiniMax-M3',
    category: 'chat',
    vendor: 'MiniMax',
    description:
      'MiniMax-M3 是 MiniMax 最新旗舰 Agentic 模型，在代码生成、工具调用与 Agent 工作流上达到 SOTA，原生支持 1M 超长上下文与图片/视频多模态理解。',
    rating: 89,
    badge: null,
    guide:
      '核心能力：MiniMax-M3 是 MiniMax 最新旗舰 Agentic 模型，在代码生成、工具调用与 Agent 工作流上达到 SOTA，原生支持 1M 超长上下文与图片/视频多模态理解。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-037',
    name: 'GLM-5.2',
    category: 'chat',
    vendor: '智谱AI',
    description:
      '智谱旗舰开源大模型，744B 参数 MoE 架构，支持真正可用的 1M 超长上下文与 128K 超长输出，主打 Agentic Coding 与长程工程任务，具备顶尖代码能力、长程任务规划与结构化工具调用，是国产编程与 Agent 工作流的首选。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：智谱旗舰开源大模型，744B 参数 MoE 架构，支持真正可用的 1M 超长上下文与 128K 超长输出，主打 Agentic Coding 与长程工程任务，具备顶尖代码能力、长程任务规划与结构化工具调用，是国产编程与 Agent 工作流的 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-038',
    name: '千问 3.7 Max',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.7 Max，本系列旗舰之作，原生多模态大模型，支持 100 万 Token 超长上下文与联网搜索，具备图片/视频/文档理解能力，在复杂推理、知识问答与多模态任务上表现顶尖，是追求最强效果的首选。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：阿里云百炼千问 3.7 Max，本系列旗舰之作，原生多模态大模型，支持 100 万 Token 超长上下文与联网搜索，具备图片/视频/文档理解能力，在复杂推理、知识问答与多模态任务上表现顶尖，是追求最强效果的首选。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-039',
    name: 'GLM-5.3 FlashX',
    category: 'chat',
    vendor: '智谱AI',
    description:
      '智谱 GLM-5.3 FlashX，保留扎实的编程、推理底子，响应更快；支持图片、视频、文档多模态输入与联网搜索，适合高频日常任务与轻量 Agent 工作流。',
    rating: 99,
    badge: null,
    guide:
      '核心能力：智谱 GLM-5.3 FlashX，保留扎实的编程、推理底子，响应更快；支持图片、视频、文档多模态输入与联网搜索，适合高频日常任务与轻量 Agent 工作流。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
  {
    id: 'chat-040',
    name: '千问 3.6 Flash',
    category: 'chat',
    vendor: '阿里巴巴',
    description:
      '阿里云百炼千问 3.6 Flash，本系列高性价比快速版，原生多模态、支持深度思考与联网搜索，响应快、成本低，适合高频日常任务。',
    rating: 100,
    badge: null,
    guide:
      '核心能力：千问 3.6 Flash 是阿里巴巴提供的对话模型，支持长上下文、深度思考与工具调用。演示简介按型号名称生成，原站完整介绍未采集。 演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。',
    source: 'chat-catalog-2.json; feature-register.json',
  },
]

/**
 * The video research trace stored each card's whole innerText, so 68 video
 * descriptions start with the card title row again ("<name> <pct>% ").
 * The source detail box and card subtitle start at the vendor sentence; drop
 * only that leading duplicate and keep the trace identity in `source`.
 */
function withoutTracePrefix(model: ModelInfo): ModelInfo {
  const prefix = `${model.name} `
  if (!model.description.startsWith(prefix)) return model
  const rest = model.description.slice(prefix.length)
  const percent = /^\d+% /.exec(rest)
  if (!percent) return model
  return { ...model, description: rest.slice(percent[0].length) }
}

export const MODELS: ModelInfo[] = MODELS_RAW.map(withoutTracePrefix)

export const VENDORS = [...new Set(MODELS.map((item) => item.vendor))]

export const CHAT_PLACEHOLDERS: Record<string, string> = {
  'chat-040':
    '描述你的问题或上传图片、视频、文档，支持深度思考与联网搜索，高性价比快速版。',
  'chat-002':
    '描述你的需求或上传图片、视频、文档，Kimi K3 为你提供深度思考、视觉理解、代码编写与智能体（Agent）能力。',
}
