import {
  ArrowUpRight,
  Bell,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  CreditCard,
  Headphones,
  History,
  Info,
  LayoutGrid,
  MapPin,
  MessageSquare,
  Monitor,
  MonitorSmartphone,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { toIntlLocale } from '@/i18n/languages'

import { newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import type { SiteMessageCategory } from '../../types'
import { useT } from '../common'
import { Dialog } from '../dialog'
import type { TopMenuModalKind } from './TopActionMenu'

const MANUAL_TABS = [
  { id: 'all', label: '全部', icon: LayoutGrid },
  { id: 'models', label: '大模型', icon: Sparkles },
  { id: 'agents', label: '智能体', icon: UserRound },
  { id: 'openapi', label: '开放API', icon: Code2 },
  { id: 'account', label: '账号与充值', icon: CreditCard },
] as const

type ManualCategory = (typeof MANUAL_TABS)[number]['id']

const MANUAL_FAQS: Array<{
  id: number
  category: Exclude<ManualCategory, 'all'>
  question: string
  answer: string
}> = [
  {
    id: 1,
    category: 'agents',
    question: 'AI 漫剧怎么用？一段故事怎么变成短片',
    answer:
      '切换到左侧「智能体」入口，选择漫剧/视频分镜工作区，输入故事大纲或角色设定后按步骤确认分镜与参考素材，即可在本机演示中生成可预览的短片样例。',
  },
  {
    id: 2,
    category: 'agents',
    question: '无限画布怎么用？',
    answer:
      '在「智能体」目录中选择无限画布类工作区，可在画布中自由添加文生图/图生图/视频节点，通过连线组合工作流并查看每一步结果。',
  },
  {
    id: 3,
    category: 'models',
    question: '模型这么多，我该选哪个？',
    answer:
      '左侧支持按全部/聊天/图片/视频/音频/我的分类筛选，也可点击「全部厂商」下拉或关键词搜索快速定位。点开任意模型旁的指南可查看适用场景说明。',
  },
  {
    id: 4,
    category: 'account',
    question: '算力余额在哪看？消费明细从哪进？',
    answer:
      '左下角与右上角「个人中心」均展示本机演示算力余额；点击「个人中心 → 消费记录」可查看本地模拟消费流水。本原型为离线演示，不产生真实扣费。',
  },
  {
    id: 5,
    category: 'openapi',
    question: '开放 API 支持哪些接口？怎么对接？',
    answer:
      '开放 API 面板展示接口接入规划说明（兼容标准 OpenAI / 多模态网关协议）。当前独立原型不连接后端服务，后续正式环境可直接通过 API 密钥对接。',
  },
  {
    id: 6,
    category: 'models',
    question: 'Token 是什么？为什么同样一句话有时贵有时便宜',
    answer:
      'Token 是模型计费与上下文计算的基本单位。不同模型的单价、是否携带历史对话、以及是否开启联网搜索/深度思考，都会影响最终消耗的演示估算值。',
  },
  {
    id: 7,
    category: 'models',
    question: '在哪里查看模型的计费方式？',
    answer:
      '在聊天输入框右上方的渠道策略浮层或模型切换处可查看各渠道的演示单价（按 Token 或按次计费）与延迟/成功率指标。',
  },
  {
    id: 8,
    category: 'account',
    question: '第一次使用，先看这一篇',
    answer:
      '选择左侧任意模型即可直接开始对话或媒体创作；右侧「消息列表」可快速跳转与批量管理轮次，左侧「对话历史」支持搜索、置顶、转移、合并与多格式导出。',
  },
  {
    id: 9,
    category: 'models',
    question: '不会写提示词怎么办？让 AI 帮你写、帮你改，或直接复用现成模板',
    answer:
      '在聊天和媒体输入框内可使用「从资产库导入文本」一键复用常用提示词模板，或在「灵感广场」浏览样例作品并将提示词与参数直接带回输入框。',
  },
  {
    id: 10,
    category: 'models',
    question: '为什么聊得越久，一条消息越贵？',
    answer:
      '多轮对话默认携带上下文历史，随轮次增加输入 Token 会累加。可在「高级设置」中调整携带最近轮数、开启智能上下文优化或随时新建对话。',
  },
  {
    id: 11,
    category: 'agents',
    question: '电商生图智能体怎么用？',
    answer:
      '在「智能体」中选择商品图/电商主图工作区，上传或复用商品参考图，设定场景风格与尺寸比例即可体验本地多图生成流程。',
  },
  {
    id: 12,
    category: 'openapi',
    question: '怎么把本站接到我常用的 AI 客户端里？',
    answer:
      '正式环境支持通过标准 Base URL 与 API Key 接入主流客户端；本纯前端演示原型暂不提供真实 API Key 签发与远端调用。',
  },
  {
    id: 13,
    category: 'models',
    question: '提示词怎么写才能出好图？',
    answer:
      '建议包含「主体描述 + 构图视角 + 光影氛围 + 画风材质」四个要素，并配合参考图资产库与分辨率/比例参数微调。',
  },
]

const MESSAGE_TABS: Array<{ id: 'all' | SiteMessageCategory; label: string }> =
  [
    { id: 'all', label: '全部' },
    { id: 'fund', label: '资金' },
    { id: 'package', label: '资源包' },
    { id: 'account', label: '账号' },
    { id: 'feedback', label: '反馈' },
    { id: 'task', label: '任务' },
  ]

const COMPLAINT_TYPES = [
  '违规接待',
  '诱导私下交易',
  '承诺不实',
  '服务态度问题',
  '其他问题',
]

const BG_PRESETS = [
  {
    id: 'none',
    label: '默认无背景图',
    value: null as string | null,
    preview: 'linear-gradient(135deg, #11131a, #1b1e28)',
  },
  {
    id: 'aurora',
    label: '深海极光',
    value:
      'radial-gradient(circle at 18% 18%, rgba(0, 202, 224, 0.24), transparent 44%), radial-gradient(circle at 84% 22%, rgba(168, 85, 247, 0.22), transparent 46%), linear-gradient(160deg, #0b111c 0%, #111626 100%)',
    preview:
      'radial-gradient(circle at 18% 18%, rgba(0, 202, 224, 0.45), transparent 55%), radial-gradient(circle at 84% 22%, rgba(168, 85, 247, 0.42), transparent 55%), linear-gradient(160deg, #0b111c 0%, #111626 100%)',
  },
  {
    id: 'amber',
    label: '暖金暮色',
    value:
      'radial-gradient(circle at 20% 24%, rgba(245, 158, 11, 0.22), transparent 45%), radial-gradient(circle at 80% 75%, rgba(236, 72, 153, 0.16), transparent 48%), linear-gradient(160deg, #17120e 0%, #13141c 100%)',
    preview:
      'radial-gradient(circle at 20% 24%, rgba(245, 158, 11, 0.42), transparent 55%), radial-gradient(circle at 80% 75%, rgba(236, 72, 153, 0.32), transparent 55%), linear-gradient(160deg, #17120e 0%, #13141c 100%)',
  },
  {
    id: 'landscape',
    label: '示例山川壁纸',
    value: 'url("/llm-demo/fixtures/result-landscape.png")',
    preview:
      'center / cover no-repeat url("/llm-demo/fixtures/result-landscape.png")',
  },
]

function readFilesAsDataUrls(
  files: File[],
  maxCount: number
): Promise<string[]> {
  const picked = files
    .filter((file) => file.type.startsWith('image/'))
    .slice(0, maxCount)
  return Promise.all(
    picked.map(
      (file) =>
        new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.addEventListener('load', () =>
            resolve(typeof reader.result === 'string' ? reader.result : '')
          )
          reader.addEventListener('error', () => resolve(''))
          reader.readAsDataURL(file)
        })
    )
  ).then((urls) => urls.filter(Boolean))
}

export function TopMenuModals({
  activeModal,
  onClose,
  onSwitchModal,
}: {
  activeModal: TopMenuModalKind | null
  onClose: () => void
  onSwitchModal: (next: TopMenuModalKind) => void
}) {
  return (
    <>
      <DeviceManagerModal
        open={activeModal === 'devices'}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      />
      <SupportNoticeModal
        open={activeModal === 'support'}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      />
      <UserManualDrawer
        open={activeModal === 'manual'}
        onClose={onClose}
        onOpenSupport={() => onSwitchModal('support')}
      />
      <SiteMessagesModal
        open={activeModal === 'messages'}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      />
      <ComplaintModal
        open={activeModal === 'complaint'}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      />
      <FeedbackModal
        open={activeModal === 'feedback'}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
        onOpenSupport={() => onSwitchModal('support')}
      />
      <BackgroundImageModal
        open={activeModal === 'bgImage'}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      />
    </>
  )
}

function DeviceManagerModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useT()
  const devices = useDemoStore((state) => state.loginDevices)
  const kickDevice = useDemoStore((state) => state.kickDevice)
  const setToast = useDemoStore((state) => state.setToast)

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      initialFocus={false}
      title={t('topMenu.devices')}
      description={t('topMenu.devicesSubtitle', { count: devices.length })}
      headerIcon={
        <span className='device-icon-wrapper'>
          <MonitorSmartphone size={20} />
        </span>
      }
      contentClassName='topmenu-modal device-container'
      headerClassName='device-header'
      closeClassName='topmenu-modal-close'
    >
      <div className='device-list'>
        {devices.map((device) => (
          <div
            key={device.id}
            className={`device-card${device.isCurrent ? ' is-current' : ''}`}
          >
            <div className='device-card-left'>
              <span className='device-card-icon' aria-hidden='true'>
                <Monitor size={17} />
              </span>
              <div className='device-card-info'>
                <div className='device-card-name'>{device.deviceName}</div>
                <div className='device-card-meta'>
                  <MapPin size={12} />
                  <span>
                    {device.ip} · {device.location}
                  </span>
                </div>
                <div className='device-card-meta'>
                  <Clock size={12} />
                  <span>{device.lastActiveAt}</span>
                </div>
              </div>
            </div>
            <div className='device-card-right'>
              {device.isCurrent ? (
                <span className='device-current-badge'>
                  <ShieldCheck size={12} />
                  {t('topMenu.currentDevice')}
                </span>
              ) : (
                <button
                  type='button'
                  className='device-kick-btn'
                  onClick={() => {
                    kickDevice(device.id)
                    setToast({
                      id: newId('toast'),
                      title: t('topMenu.deviceKicked'),
                      variant: 'success',
                    })
                  }}
                >
                  {t('topMenu.kickDevice')}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Dialog>
  )
}

function SupportNoticeModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useT()
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      initialFocus={false}
      title={t('topMenu.supportOfflineTitle')}
      contentClassName='topmenu-modal tishikuang-container'
      headerClassName='tishikuang-header'
      titleClassName='tishikuang-title'
      closeClassName='topmenu-modal-close'
    >
      <div className='tishikuang-body'>
        <p className='tishikuang-line'>{t('topMenu.supportHoursLabel')}</p>
        <p className='tishikuang-hours'>{t('topMenu.supportHoursValue')}</p>
        <p className='tishikuang-hint'>{t('topMenu.supportHoursHint')}</p>
      </div>
      <div className='tishikuang-footer'>
        <button
          type='button'
          className='tishikuang-button primary'
          onClick={() => onOpenChange(false)}
        >
          {t('common.confirm')}
        </button>
      </div>
    </Dialog>
  )
}

function UserManualDrawer({
  open,
  onClose,
  onOpenSupport,
}: {
  open: boolean
  onClose: () => void
  onOpenSupport: () => void
}) {
  const { t } = useT()
  const privacyMode = useDemoStore((state) => state.privacyMode)
  const userNickname = useDemoStore((state) => state.userNickname)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<ManualCategory>('all')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return MANUAL_FAQS.filter((item) => {
      if (tab !== 'all' && item.category !== tab) return false
      if (!term) return true
      return (
        item.question.toLowerCase().includes(term) ||
        item.answer.toLowerCase().includes(term)
      )
    })
  }, [query, tab])

  if (!open) return null

  const displayName = privacyMode ? '••••' : userNickname || t('nav.localUser')

  return createPortal(
    <div className='yhsc-overlay' onClick={onClose}>
      <aside
        className='yhsc-panel'
        role='dialog'
        aria-modal='true'
        aria-label={t('topMenu.manual')}
        onClick={(event) => event.stopPropagation()}
      >
        <span className='yhsc-top-shimmer' aria-hidden='true' />
        <div className='yhsc-header'>
          <div>
            <h3 className='yhsc-greeting'>
              <span className='yhsc-hi'>Hi，</span>
              <span>{displayName}</span>
            </h3>
            <p className='yhsc-subtitle'>{t('topMenu.manualSubtitle')}</p>
          </div>
          <button
            type='button'
            className='yhsc-close-btn'
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        <label className='yhsc-search'>
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('topMenu.manualSearch')}
            aria-label={t('topMenu.manualSearch')}
          />
          {query ? (
            <button
              type='button'
              className='yhsc-search-clear'
              aria-label={t('nav.clearSearch')}
              onClick={() => setQuery('')}
            >
              <X size={12} />
            </button>
          ) : null}
        </label>

        <div className='yhsc-tabs' role='tablist'>
          {MANUAL_TABS.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type='button'
                role='tab'
                aria-selected={active}
                className={`yhsc-tab${active ? ' active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <span className='yhsc-tab-icon' aria-hidden='true'>
                  <Icon size={16} />
                </span>
                <span className='yhsc-tab-label'>{item.label}</span>
              </button>
            )
          })}
        </div>

        <div className='yhsc-list'>
          {filtered.length === 0 ? (
            <div className='yhsc-empty'>{t('nav.emptyModels')}</div>
          ) : (
            filtered.map((faq, index) => {
              const isOpen = expandedId === faq.id
              return (
                <div
                  key={faq.id}
                  className={`yhsc-faq-item${isOpen ? ' is-open' : ''}`}
                >
                  <button
                    type='button'
                    className='yhsc-faq-btn'
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedId((current) =>
                        current === faq.id ? null : faq.id
                      )
                    }
                  >
                    <span className='yhsc-faq-num'>{index + 1}</span>
                    <span className='yhsc-faq-q'>{faq.question}</span>
                    <ArrowUpRight
                      size={13}
                      className='yhsc-faq-arrow'
                      aria-hidden='true'
                    />
                  </button>
                  {isOpen ? (
                    <div className='yhsc-faq-a'>{faq.answer}</div>
                  ) : null}
                </div>
              )
            })
          )}
        </div>

        <div className='yhsc-footer'>
          <button
            type='button'
            className='yhsc-support-btn'
            onClick={onOpenSupport}
          >
            <Headphones size={15} />
            <span>{t('topMenu.onlineSupport')}</span>
          </button>
        </div>
      </aside>
    </div>,
    document.body
  )
}

function SiteMessagesModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useT()
  const messages = useDemoStore((state) => state.siteMessages)
  const markRead = useDemoStore((state) => state.markSiteMessageRead)
  const markAllRead = useDemoStore((state) => state.markAllSiteMessagesRead)
  const deleteMessages = useDemoStore((state) => state.deleteSiteMessages)

  const [tab, setTab] = useState<'all' | SiteMessageCategory>('all')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  useEffect(() => {
    if (!open) {
      setBatchMode(false)
      setSelectedIds([])
    }
  }, [open])

  const filtered = useMemo(
    () =>
      messages.filter((item) => (tab === 'all' ? true : item.category === tab)),
    [messages, tab]
  )
  const unreadCount = messages.filter((item) => !item.read).length

  const toggleSelect = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      initialFocus={false}
      title={t('topMenu.messages')}
      description={t('topMenu.messagesSubtitle')}
      headerIcon={
        <span className='site-msg-icon-wrap'>
          <MessageSquare size={18} />
        </span>
      }
      contentClassName='topmenu-modal site-msg-modal'
      headerClassName='site-msg-header'
      closeClassName='topmenu-modal-close'
    >
      <div className='site-msg-toolbar'>
        <div className='site-msg-tabs'>
          {MESSAGE_TABS.map((item) => (
            <button
              key={item.id}
              type='button'
              className={`site-msg-tab${tab === item.id ? ' active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className='site-msg-actions'>
          <button
            type='button'
            className='site-msg-btn'
            disabled={unreadCount === 0}
            onClick={markAllRead}
          >
            {t('topMenu.markAllRead')}
          </button>
          <button
            type='button'
            className={`site-msg-btn is-primary${batchMode ? ' active' : ''}`}
            onClick={() => {
              setBatchMode((value) => !value)
              setSelectedIds([])
            }}
          >
            {t('topMenu.batchManage')}
          </button>
        </div>
      </div>

      {batchMode ? (
        <div className='site-msg-batch-bar'>
          <span>已选 {selectedIds.length} 条</span>
          <div className='site-msg-batch-btns'>
            <button
              type='button'
              className='site-msg-btn'
              disabled={selectedIds.length === 0}
              onClick={() => {
                for (const id of selectedIds) markRead(id)
                setSelectedIds([])
              }}
            >
              标为已读
            </button>
            <button
              type='button'
              className='site-msg-btn is-danger'
              disabled={selectedIds.length === 0}
              onClick={() => {
                deleteMessages(selectedIds)
                setSelectedIds([])
              }}
            >
              <Trash2 size={12} />
              删除所选
            </button>
          </div>
        </div>
      ) : null}

      <div className='site-msg-list'>
        {filtered.length === 0 ? (
          <div className='site-msg-empty'>
            <Bell size={22} />
            <span>暂无站内消息</span>
          </div>
        ) : (
          filtered.map((item) => {
            const expanded = expandedId === item.id
            const checked = selectedIds.includes(item.id)
            return (
              <div
                key={item.id}
                className={`site-msg-card${item.read ? '' : ' is-unread'}`}
              >
                <div
                  className='site-msg-card-head'
                  role='button'
                  tabIndex={0}
                  onClick={() => {
                    if (batchMode) {
                      toggleSelect(item.id)
                      return
                    }
                    if (!item.read) markRead(item.id)
                    setExpandedId((current) =>
                      current === item.id ? null : item.id
                    )
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      if (batchMode) toggleSelect(item.id)
                      else {
                        if (!item.read) markRead(item.id)
                        setExpandedId((current) =>
                          current === item.id ? null : item.id
                        )
                      }
                    }
                  }}
                >
                  {batchMode ? (
                    <input
                      type='checkbox'
                      checked={checked}
                      aria-label={item.title}
                      onChange={() => toggleSelect(item.id)}
                      onClick={(event) => event.stopPropagation()}
                    />
                  ) : null}
                  <div className='site-msg-card-title-col'>
                    <div className='site-msg-card-title'>
                      {!item.read ? (
                        <span className='site-msg-unread-dot' />
                      ) : null}
                      <span>{item.title}</span>
                    </div>
                    <div className='site-msg-card-time'>{item.createdAt}</div>
                  </div>
                  <div className='site-msg-card-right'>
                    <span className='site-msg-tag'>{item.tag}</span>
                    {expanded ? (
                      <ChevronUp size={15} />
                    ) : (
                      <ChevronDown size={15} />
                    )}
                  </div>
                </div>
                {expanded ? (
                  <div className='site-msg-card-body'>{item.content}</div>
                ) : null}
              </div>
            )
          })
        )}
      </div>
    </Dialog>
  )
}

function ComplaintModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useT()
  const addComplaint = useDemoStore((state) => state.addComplaint)
  const setToast = useDemoStore((state) => state.setToast)
  const [issueType, setIssueType] = useState(COMPLAINT_TYPES[0])
  const [typeOpen, setTypeOpen] = useState(false)
  const [content, setContent] = useState('')
  const [contact, setContact] = useState('')
  const [images, setImages] = useState<Array<{ id: string; url: string }>>([])
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      setTypeOpen(false)
      setError('')
    }
  }, [open])

  const appendFiles = async (files: File[]) => {
    const remaining = 6 - images.length
    if (remaining <= 0) return
    const next = await readFilesAsDataUrls(files, remaining)
    if (next.length > 0) {
      setImages((current) => [
        ...current,
        ...next.map((url) => ({ id: newId('img'), url })),
      ])
    }
  }

  const submit = () => {
    if (content.trim().length < 10) {
      setError('请至少填写 10 个字的投诉内容，便于核查')
      return
    }
    addComplaint({
      id: newId('complaint'),
      issueType,
      content: content.trim(),
      contact: contact.trim() || undefined,
      images: images.map((item) => item.url),
      createdAt: Date.now(),
    })
    setToast({
      id: newId('toast'),
      title: t('topMenu.complaintSubmitted'),
      variant: 'success',
    })
    setContent('')
    setContact('')
    setImages([])
    setError('')
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      initialFocus={false}
      title={t('topMenu.complaint')}
      description='包含对客服的投诉。如遇违规接待、诱导私下交易或承诺不实，可在这里提交。'
      headerIcon={
        <span className='complaint-mark'>
          <ShieldAlert size={18} />
        </span>
      }
      contentClassName='topmenu-modal complaint-panel'
      headerClassName='complaint-header'
      closeClassName='topmenu-modal-close'
    >
      <div
        className='complaint-body'
        onPaste={(event) => {
          const files = [...event.clipboardData.files]
          if (files.length > 0) void appendFiles(files)
        }}
      >
        <div className='complaint-field'>
          <label className='complaint-label'>问题类型</label>
          <div className='complaint-select-wrap'>
            <button
              type='button'
              className='complaint-select-trigger'
              aria-expanded={typeOpen}
              onClick={() => setTypeOpen((value) => !value)}
            >
              <span className='complaint-select-val'>
                <span className='complaint-red-dot' />
                {issueType}
              </span>
              <ChevronDown size={14} />
            </button>
            {typeOpen ? (
              <div className='complaint-select-menu' role='listbox'>
                {COMPLAINT_TYPES.map((option) => (
                  <button
                    key={option}
                    type='button'
                    role='option'
                    aria-selected={issueType === option}
                    className={`complaint-select-opt${issueType === option ? ' active' : ''}`}
                    onClick={() => {
                      setIssueType(option)
                      setTypeOpen(false)
                    }}
                  >
                    {option}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className='complaint-field'>
          <label className='complaint-label' htmlFor='complaint-content'>
            投诉内容
          </label>
          <textarea
            id='complaint-content'
            className='complaint-textarea'
            maxLength={1000}
            value={content}
            onChange={(event) => {
              setContent(event.target.value)
              if (error) setError('')
            }}
            placeholder='请尽量写清时间、沟通方式、对方承诺或违规行为，便于核查。'
          />
          <div className='complaint-counter'>
            {content.length}/1000，至少10个字
          </div>
        </div>

        <div className='complaint-field'>
          <label className='complaint-label' htmlFor='complaint-contact'>
            联系方式（选填）
          </label>
          <input
            id='complaint-contact'
            type='text'
            className='complaint-input'
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            placeholder='手机 / 微信 / 邮箱，方便反馈处理结果'
          />
        </div>

        <div className='complaint-field'>
          <span className='complaint-label'>上传图片（选填）</span>
          <button
            type='button'
            className='complaint-upload-trigger'
            disabled={images.length >= 6}
            onClick={() => fileRef.current?.click()}
          >
            <Plus size={16} />
            <strong>添加截图</strong>
            <span>最多 6 张，可直接 Ctrl+V 粘贴截图</span>
          </button>
          <input
            ref={fileRef}
            type='file'
            accept='image/*'
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              if (files.length > 0) void appendFiles(files)
              event.target.value = ''
            }}
          />
          {images.length > 0 ? (
            <div className='topmenu-img-thumbs'>
              {images.map((item) => (
                <div className='topmenu-img-thumb' key={item.id}>
                  <img src={item.url} alt='' />
                  <button
                    type='button'
                    aria-label={t('common.remove')}
                    onClick={() =>
                      setImages((current) =>
                        current.filter((entry) => entry.id !== item.id)
                      )
                    }
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {error ? (
          <p className='form-error' role='alert'>
            {error}
          </p>
        ) : null}

        <div className='complaint-footer'>
          <button
            type='button'
            className='complaint-cancel-btn'
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel')}
          </button>
          <button
            type='button'
            className='complaint-submit-btn'
            onClick={submit}
          >
            {t('topMenu.complaintSubmit')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

function FeedbackModal({
  open,
  onOpenChange,
  onOpenSupport,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenSupport: () => void
}) {
  const { t, language } = useT()
  const feedbacks = useDemoStore((state) => state.feedbacks)
  const addFeedback = useDemoStore((state) => state.addFeedback)
  const setToast = useDemoStore((state) => state.setToast)
  const [tab, setTab] = useState<'submit' | 'history'>('submit')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [images, setImages] = useState<Array<{ id: string; url: string }>>([])
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const intlLocale = toIntlLocale(language) ?? 'zh-CN'

  const appendFiles = async (files: File[]) => {
    const remaining = 9 - images.length
    if (remaining <= 0) return
    const next = await readFilesAsDataUrls(files, remaining)
    if (next.length > 0) {
      setImages((current) => [
        ...current,
        ...next.map((url) => ({ id: newId('img'), url })),
      ])
    }
  }

  const submit = () => {
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError('请输入反馈标题')
      return
    }
    addFeedback({
      id: newId('fb'),
      title: cleanTitle.slice(0, 50),
      description: description.trim().slice(0, 800),
      images: images.map((item) => item.url),
      status: '已收到（本地演示）',
      createdAt: Date.now(),
    })
    setToast({
      id: newId('toast'),
      title: t('topMenu.feedbackSubmitted'),
      variant: 'success',
    })
    setTitle('')
    setDescription('')
    setImages([])
    setError('')
    setTab('history')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      initialFocus={false}
      title={t('topMenu.feedback')}
      contentClassName='topmenu-modal feedback-container'
      headerClassName='feedback-dialog-header'
      closeClassName='topmenu-modal-close'
    >
      <span className='feedback-top-shimmer' aria-hidden='true' />
      <div className='feedback-hero'>
        <span className='feedback-icon-wrapper' aria-hidden='true'>
          <Pencil size={24} />
        </span>
        <h3>{t('topMenu.feedback')}</h3>
      </div>

      <div className='feedback-tabs' role='tablist'>
        <button
          type='button'
          role='tab'
          aria-selected={tab === 'submit'}
          className={`feedback-tab${tab === 'submit' ? ' active' : ''}`}
          onClick={() => setTab('submit')}
        >
          <Pencil size={13} />
          <span>{t('topMenu.feedbackSubmit')}</span>
        </button>
        <button
          type='button'
          role='tab'
          aria-selected={tab === 'history'}
          className={`feedback-tab${tab === 'history' ? ' active' : ''}`}
          onClick={() => setTab('history')}
        >
          <History size={13} />
          <span>
            {t('topMenu.feedbackHistory')} ({feedbacks.length})
          </span>
        </button>
      </div>

      {tab === 'submit' ? (
        <div className='feedback-form'>
          <div className='feedback-notice'>
            <Info size={14} className='feedback-notice-icon' />
            <div className='feedback-notice-text'>
              此处仅用于提交 <b>BUG</b> 或 <b>建议</b>
              ，技术团队收到后会评估并修复，但<b>不会逐一回复</b>
              。如需即时沟通解答，请点击
              <button
                type='button'
                className='notice-kefu-btn'
                onClick={onOpenSupport}
              >
                <Headphones size={11} />
                {t('topMenu.support')}
              </button>
            </div>
          </div>

          <div className='feedback-field'>
            <label className='feedback-label' htmlFor='feedback-title'>
              标题 <span className='feedback-req'>*</span>
            </label>
            <input
              id='feedback-title'
              type='text'
              className='feedback-input'
              maxLength={50}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                if (error) setError('')
              }}
              placeholder='请输入反馈标题（最多50个字符）'
            />
            <div className='feedback-counter'>{title.length}/50</div>
          </div>

          <div className='feedback-field'>
            <label className='feedback-label' htmlFor='feedback-desc'>
              描述
            </label>
            <textarea
              id='feedback-desc'
              className='feedback-textarea'
              maxLength={800}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder='请详细描述您的问题或建议（最多800个字符）'
            />
            <div className='feedback-counter'>{description.length}/800</div>
          </div>

          <div className='feedback-field'>
            <span className='feedback-label'>
              图片 <small>（最多9张）</small>
            </span>
            <div className='feedback-upload-row'>
              <button
                type='button'
                className='feedback-upload-box'
                disabled={images.length >= 9}
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={16} />
                <span>添加图片</span>
              </button>
              {images.map((item) => (
                <div className='topmenu-img-thumb' key={item.id}>
                  <img src={item.url} alt='' />
                  <button
                    type='button'
                    aria-label={t('common.remove')}
                    onClick={() =>
                      setImages((current) =>
                        current.filter((entry) => entry.id !== item.id)
                      )
                    }
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
            <input
              ref={fileRef}
              type='file'
              accept='image/*'
              multiple
              hidden
              onChange={(event) => {
                const files = [...(event.target.files ?? [])]
                if (files.length > 0) void appendFiles(files)
                event.target.value = ''
              }}
            />
          </div>

          {error ? (
            <p className='form-error' role='alert'>
              {error}
            </p>
          ) : null}

          <div className='feedback-footer'>
            <button
              type='button'
              className='feedback-cancel-btn'
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type='button'
              className='feedback-submit-btn'
              onClick={submit}
            >
              {t('topMenu.feedbackSubmit')}
            </button>
          </div>
        </div>
      ) : (
        <div className='feedback-history-list'>
          {feedbacks.length === 0 ? (
            <div className='site-msg-empty'>暂无反馈记录</div>
          ) : (
            feedbacks.map((item) => (
              <div className='feedback-history-card' key={item.id}>
                <div className='feedback-history-head'>
                  <strong>{item.title}</strong>
                  <span className='feedback-history-status'>{item.status}</span>
                </div>
                {item.description ? (
                  <p className='feedback-history-desc'>{item.description}</p>
                ) : null}
                <div className='feedback-history-time'>
                  {new Intl.DateTimeFormat(intlLocale, {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(item.createdAt)}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </Dialog>
  )
}

function BackgroundImageModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useT()
  const customBgImage = useDemoStore((state) => state.customBgImage)
  const setCustomBgImage = useDemoStore((state) => state.setCustomBgImage)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleUpload = async (files: File[]) => {
    const urls = await readFilesAsDataUrls(files, 1)
    if (urls[0]) setCustomBgImage(`url("${urls[0]}")`)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      initialFocus={false}
      title={t('topMenu.bgImage')}
      description={t('topMenu.bgImageDesc')}
      contentClassName='topmenu-modal bg-image-modal'
      closeClassName='topmenu-modal-close'
    >
      <div className='bg-preset-grid'>
        {BG_PRESETS.map((preset) => {
          const active = customBgImage === preset.value
          return (
            <button
              key={preset.id}
              type='button'
              className={`bg-preset-card${active ? ' active' : ''}`}
              onClick={() => setCustomBgImage(preset.value)}
            >
              <span
                className='bg-preset-swatch'
                style={{ background: preset.preview }}
              />
              <span className='bg-preset-label'>{preset.label}</span>
            </button>
          )
        })}
      </div>
      <div className='bg-upload-row'>
        <button
          type='button'
          className='zcxzq-btn-secondary'
          onClick={() => fileRef.current?.click()}
        >
          上传本地图片作为背景
        </button>
        {customBgImage ? (
          <button
            type='button'
            className='zcxzq-btn-secondary'
            onClick={() => setCustomBgImage(null)}
          >
            恢复默认背景
          </button>
        ) : null}
        <input
          ref={fileRef}
          type='file'
          accept='image/*'
          hidden
          onChange={(event) => {
            const files = [...(event.target.files ?? [])]
            if (files.length > 0) void handleUpload(files)
            event.target.value = ''
          }}
        />
      </div>
    </Dialog>
  )
}
