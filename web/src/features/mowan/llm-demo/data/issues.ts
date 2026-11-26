import type { SourceIssue } from '../types'

export const ISSUES: SourceIssue[] = [
  {
    id: 'D-01',
    title: '图片参考数量冲突',
    statement: '纳米香蕉Pro/2 Token版：卡片最多14张，输入提示最多11张',
    handling: '保留两处文案，实际上传上限未验',
    source: 'evidence/image-research.json',
  },
  {
    id: 'D-02',
    title: '图片参考数量冲突',
    statement: 'VIDU Iamge 2卡片最多7张，输入提示最多14张',
    handling: '保留站点拼写和冲突，不先选一个作为要求',
    source: 'evidence/image-research.json',
  },
  {
    id: 'D-03',
    title: '初轮型号归属纠正',
    statement: '旧media记录把TT Image2既有2K/高表单记在2.5下；本轮已逐型号重采',
    handling: '本表以image-research的24型号表单为准',
    source: 'evidence/image-research.json',
  },
  {
    id: 'D-04',
    title: '技能按需正文长度',
    statement: '首次文字转录6万有误；创建截图显示5万（常驻3万）',
    handling: '已按截图纠正；服务端拦截未提交验证',
    source: 'evidence/enhancements-26-skills-create-form.png',
  },
  {
    id: 'D-05',
    title: '当前值与默认值',
    statement: '登录态账号设置、记忆和选定渠道可能沿用历史偏好',
    handling: '所有所见值均按当前值处理，不称出厂默认',
    source: 'enhancements.json',
  },
  {
    id: 'D-06',
    title: '持久化边界',
    statement: '技能勾选0→1→0只证明界面恢复；高级设置关闭试验未产生有效脏值',
    handling: '不推断已回滚数据库或关闭一定不保存',
    source: 'enhancements.json',
  },
  {
    id: 'D-07',
    title: '聊天目录懒加载',
    statement:
      '聊天跨采集名称并集40，逐型号工具条已开40；单会话曾只渲染39，千问3.6 Flash通过搜索补开',
    handling: '以40名称并集记录本轮覆盖；动态目录以后仍需重新核对',
    source: 'chat-model-supplement.json',
  },
  {
    id: 'D-08',
    title: '执行覆盖限制',
    statement:
      '未提交聊天/图像/视频/音频生成任务、未上传、未创建音色、未执行删除；技能勾选恢复界面；AI歌词入口尝试点击未确认响应',
    handling: '成功产物、状态机、扣费退款、上传拦截及AI歌词调用情况仍待核验',
    source: 'media-audio-supplement.json',
  },
  {
    id: 'D-09',
    title: '视频候选矩阵',
    statement:
      '表单打开覆盖与逐菜单候选枚举是两种覆盖；视频多数只有可见当前值/说明范围',
    handling: '表中不得把分辨率范围或时长范围称作完整候选',
    source: 'media-video-supplement.json',
  },
]
