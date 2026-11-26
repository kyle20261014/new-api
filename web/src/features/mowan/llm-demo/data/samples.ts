import type { ChartPayload, ChartType, MindmapNode } from '../types'

export const MINDMAP_SAMPLE: MindmapNode = {
  id: 'root',
  label: '魔丸 AI 工作台',
  children: [
    {
      id: 'chat',
      label: '聊天',
      children: [
        { id: 'chat-models', label: '40 个对话模型' },
        { id: 'chat-tools', label: '搜索 / 记忆 / 技能' },
        { id: 'chat-multi', label: '多模型比较' },
      ],
    },
    {
      id: 'image',
      label: '图片',
      children: [
        { id: 'image-models', label: '24 个图像模型' },
        { id: 'image-params', label: '比例 / 分辨率 / GIF' },
        { id: 'image-tasks', label: '任务生命周期' },
      ],
    },
    {
      id: 'video',
      label: '视频',
      children: [
        { id: 'video-models', label: '73 个视频模型' },
        { id: 'video-flow', label: '参考 / 首尾帧 / 数字人' },
        { id: 'video-camera', label: '运镜库' },
      ],
    },
    {
      id: 'audio',
      label: '音频',
      children: [
        { id: 'audio-music', label: '音乐生成' },
        { id: 'audio-tts', label: '语音合成' },
        { id: 'audio-clone', label: '音色克隆' },
      ],
    },
    {
      id: 'artifact',
      label: '本地产物',
      children: [
        { id: 'artifact-chart', label: '12 类图表' },
        { id: 'artifact-doc', label: 'Office 文件' },
        { id: 'artifact-web', label: '网页沙箱' },
      ],
    },
  ],
}

const months = ['1月', '2月', '3月', '4月', '5月', '6月']

export const CHART_SAMPLES: Record<ChartType, ChartPayload> = {
  line: {
    type: 'chart',
    chartType: 'line',
    title: '月度生成量',
    categories: months,
    series: [
      { name: '图片', values: [120, 168, 152, 220, 248, 286] },
      { name: '视频', values: [60, 74, 96, 108, 132, 154] },
    ],
  },
  bar: {
    type: 'chart',
    chartType: 'bar',
    title: '各品类任务数',
    categories: ['聊天', '图片', '视频', '音频'],
    series: [{ name: '任务数', values: [346, 286, 154, 48] }],
  },
  hbar: {
    type: 'chart',
    chartType: 'hbar',
    title: '模型覆盖 Top 6',
    categories: ['字节跳动', '阿里巴巴', 'MiniMax', '快手', '腾讯', '大厂直供'],
    series: [{ name: '型号数', values: [42, 24, 10, 9, 5, 11] }],
  },
  pie: {
    type: 'chart',
    chartType: 'pie',
    title: '143 型号品类分布',
    categories: ['聊天', '图片', '视频', '音频'],
    series: [{ name: '型号数', values: [40, 24, 73, 6] }],
  },
  scatter: {
    type: 'chart',
    chartType: 'scatter',
    title: '成功率与延迟',
    categories: ['官方', 'ABX', 'ZG', '火山', '备用'],
    series: [
      { name: '延迟(秒)', values: [6.4, 4.5, 3.8, 18, 12.4] },
      { name: '成功率(%)', values: [92.7, 95.5, 93.7, 100, 72.6] },
    ],
  },
  radar: {
    type: 'chart',
    chartType: 'radar',
    title: '能力雷达',
    categories: ['推理', '代码', '多模态', '长上下文', '工具调用', '性价比'],
    series: [
      { name: '旗舰型号', values: [92, 88, 86, 95, 90, 72] },
      { name: '轻量型号', values: [74, 70, 68, 80, 76, 94] },
    ],
  },
  funnel: {
    type: 'chart',
    chartType: 'funnel',
    title: '任务转化',
    categories: ['打开', '填写', '提交', '成功', '下载'],
    series: [{ name: '任务', values: [1200, 880, 640, 575, 420] }],
  },
  gauge: {
    type: 'chart',
    chartType: 'gauge',
    title: '任务成功率',
    categories: ['成功率'],
    series: [{ name: '成功率', values: [89] }],
    valueSuffix: '%',
  },
  heatmap: {
    type: 'chart',
    chartType: 'heatmap',
    title: '一周提交热力',
    categories: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
    series: [
      { name: '上午', values: [12, 18, 22, 19, 26, 8, 6] },
      { name: '下午', values: [24, 30, 28, 34, 38, 12, 9] },
      { name: '晚间', values: [9, 12, 16, 15, 20, 22, 18] },
    ],
  },
  treemap: {
    type: 'chart',
    chartType: 'treemap',
    title: '模块功能量',
    categories: [
      '聊天基础',
      '视频参数',
      '图片参数',
      '高级设置',
      '技能广场',
      '音视频处理',
    ],
    series: [{ name: '功能数', values: [96, 312, 168, 32, 65, 18] }],
  },
  sankey: {
    type: 'chart',
    chartType: 'sankey',
    title: '任务流向',
    categories: ['聊天', '图片', '视频', '成功', '失败', '取消'],
    series: [{ name: '任务', values: [320, 260, 140, 64, 8, 4] }],
  },
  candlestick: {
    type: 'chart',
    chartType: 'candlestick',
    title: '每日任务量区间',
    categories: ['11-14', '11-15', '11-16', '11-17', '11-18', '11-19', '11-20'],
    series: [
      { name: '开盘', values: [42, 48, 45, 52, 58, 55, 62] },
      { name: '最高', values: [58, 61, 60, 68, 72, 70, 80] },
      { name: '最低', values: [38, 42, 40, 46, 50, 48, 56] },
      { name: '收盘', values: [50, 45, 57, 60, 68, 64, 76] },
    ],
  },
}

export const CHART_TYPE_ORDER: ChartType[] = [
  'line',
  'bar',
  'hbar',
  'pie',
  'scatter',
  'radar',
  'funnel',
  'gauge',
  'heatmap',
  'treemap',
  'sankey',
  'candlestick',
]

export const WEB_SAMPLE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Aurora 发布页 · 沙箱样例</title>
<style>
  :root { color-scheme: dark; --bg:#080b10; --panel:#0e131b; --text:#eef3f8; --muted:#8e9aaa; --accent:#31d3e8; --amber:#f5b544; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:ui-sans-serif,system-ui,sans-serif; background:radial-gradient(900px 500px at 75% -10%, #173344 0%, transparent 60%), var(--bg); color:var(--text); }
  main { max-width:880px; margin:0 auto; padding:56px 28px; }
  .eyebrow { color:var(--accent); letter-spacing:.18em; font-size:12px; text-transform:uppercase; }
  h1 { font-size:clamp(36px,7vw,68px); line-height:1.02; letter-spacing:-.045em; margin:18px 0; }
  p { color:var(--muted); font-size:17px; line-height:1.7; max-width:54ch; }
  .row { display:flex; gap:12px; flex-wrap:wrap; margin-top:28px; }
  button, a { border-radius:999px; padding:12px 20px; font:inherit; cursor:pointer; text-decoration:none; }
  button { border:0; background:var(--accent); color:#051015; font-weight:700; }
  a { border:1px solid #283241; color:var(--text); }
  .card { margin-top:48px; background:linear-gradient(180deg,#101722,#0b1017); border:1px solid #1c2633; border-radius:18px; padding:22px; }
  .meter { height:8px; border-radius:99px; background:#1b2532; overflow:hidden; margin-top:16px; }
  .meter i { display:block; height:100%; width:72%; background:linear-gradient(90deg,var(--accent),var(--amber)); }
  code { color:var(--amber); }
  .ok { color:var(--accent); font-weight:700; }
</style>
</head>
<body>
<main>
  <div class="eyebrow">Sandboxed local preview</div>
  <h1>把想法，变成<br />可以运行的页面。</h1>
  <p>这是一个完全离线的 HTML 样例，由聊天中的网页生成卡片载入 iframe 沙箱。它没有网络请求，也不会访问父页面。</p>
  <div class="row">
    <button id="cta">点击计数：0</button>
    <a href="#details">查看结构说明</a>
  </div>
  <section class="card" id="details">
    <strong>本地状态</strong>
    <p id="status">脚本已加载，等待交互。</p>
    <div class="meter"><i></i></div>
    <p>渲染路径：<code>iframe[sandbox=allow-scripts]</code> · 停止即卸载。</p>
  </section>
</main>
<script>
  let count = 0;
  const button = document.getElementById('cta');
  const status = document.getElementById('status');
  button.addEventListener('click', () => {
    count += 1;
    button.textContent = '点击计数：' + count;
    status.innerHTML = '<span class="ok">交互成功</span> · 沙箱内脚本运行正常，共点击 ' + count + ' 次。';
  });
</script>
</body>
</html>`
