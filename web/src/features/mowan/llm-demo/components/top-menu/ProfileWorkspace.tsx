import {
  ArrowLeft,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Headphones,
  KeyRound,
  Layers,
  MessageSquareText,
  Pencil,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { INSPIRATIONS } from '../../data/workspaces'
import { useDemoStore } from '../../store'
import type { DemoPanel } from '../../types'
import { useT } from '../common'
import { Dialog } from '../dialog'
import type { TopMenuModalKind } from './TopActionMenu'

type WorkFilter = 'all' | 'video' | 'image' | 'audio' | 'inspiration'
type DateRange = 'all' | '7d' | '30d'

interface ProfileWorkItem {
  id: string
  kind: Exclude<WorkFilter, 'all'>
  title: string
  url?: string
  createdAt: number
  deletableAssetId?: string
}

function ProfileWorkMedia({ item }: { item: ProfileWorkItem }) {
  if (item.kind === 'video' && item.url) {
    return <video src={item.url} muted preload='metadata' />
  }
  if (item.kind === 'audio') {
    return (
      <div className='wode-work-audio-thumb'>
        <Sparkles size={22} />
        <span>AUDIO</span>
      </div>
    )
  }
  if (item.url) {
    return <img src={item.url} alt='' />
  }
  return (
    <div className='wode-work-audio-thumb'>
      <Layers size={20} />
    </div>
  )
}

export function ProfileWorkspace({
  onBack,
  onOpenPanel,
  onOpenTopModal,
}: {
  onBack: () => void
  onOpenPanel: (panel: DemoPanel) => void
  onOpenTopModal: (modal: TopMenuModalKind) => void
}) {
  const { t } = useT()
  const privacyMode = useDemoStore((state) => state.privacyMode)
  const userNickname = useDemoStore((state) => state.userNickname)
  const setUserNickname = useDemoStore((state) => state.setUserNickname)
  const lowBalanceAlert = useDemoStore((state) => state.lowBalanceAlert)
  const setLowBalanceAlert = useDemoStore((state) => state.setLowBalanceAlert)
  const assets = useDemoStore((state) => state.assets)
  const removeAssets = useDemoStore((state) => state.removeAssets)
  const tasks = useDemoStore((state) => state.tasks)
  const ledger = useDemoStore((state) => state.ledger)
  const favoriteInspirationIds = useDemoStore(
    (state) => state.favoriteInspirationIds
  )

  const [filter, setFilter] = useState<WorkFilter>('all')
  const [dateRange, setDateRange] = useState<DateRange>('all')
  const [dateMenuOpen, setDateMenuOpen] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [tipVisible, setTipVisible] = useState(true)
  const [editingNick, setEditingNick] = useState(false)
  const [nickDraft, setNickDraft] = useState(userNickname)
  const [accountOpen, setAccountOpen] = useState(false)
  const [infoDialog, setInfoDialog] = useState<
    null | 'ledger' | 'terms' | 'privacy'
  >(null)

  const works = useMemo<ProfileWorkItem[]>(() => {
    const items: ProfileWorkItem[] = []
    for (const task of tasks) {
      if (task.status !== 'succeeded') continue
      if (
        task.category === 'image' ||
        task.category === 'video' ||
        task.category === 'audio'
      ) {
        items.push({
          id: `task-${task.id}`,
          kind: task.category,
          title: task.prompt.slice(0, 32) || task.modelId,
          url: task.artifact?.url ?? task.artifacts?.[0]?.url,
          createdAt: task.createdAt,
        })
      }
    }
    for (const asset of assets) {
      if (
        asset.kind === 'image' ||
        asset.kind === 'video' ||
        asset.kind === 'audio'
      ) {
        items.push({
          id: `asset-${asset.id}`,
          kind: asset.kind,
          title: asset.name,
          url: asset.url,
          createdAt: asset.createdAt,
          deletableAssetId: asset.id,
        })
      }
    }
    for (const favId of favoriteInspirationIds) {
      const hit = INSPIRATIONS.find((item) => item.id === favId)
      if (hit) {
        items.push({
          id: `insp-${hit.id}`,
          kind: 'inspiration',
          title: hit.title,
          url: hit.cover,
          createdAt: Date.now() - 86_400_000,
        })
      }
    }
    return items
  }, [assets, favoriteInspirationIds, tasks])

  const filteredWorks = useMemo(() => {
    const now = Date.now()
    return works.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false
      if (dateRange === '7d' && now - item.createdAt > 7 * 86_400_000) {
        return false
      }
      if (dateRange === '30d' && now - item.createdAt > 30 * 86_400_000) {
        return false
      }
      return true
    })
  }, [dateRange, filter, works])

  const displayNickname = privacyMode
    ? '🔒••••'
    : userNickname || t('nav.localUser')

  const avatarChar = privacyMode
    ? '🔒'
    : (userNickname.trim()[0] ?? '魔').toUpperCase()

  let dateLabel = '选择日期'
  if (dateRange === '7d') {
    dateLabel = '最近 7 天'
  } else if (dateRange === '30d') {
    dateLabel = '最近 30 天'
  }

  const toggleWorkSelect = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    )
  }

  return (
    <div className='wode-container'>
      <div className='wode-layout'>
        <section className='works-section-wrapper'>
          <div className='wode-works-header'>
            <div className='wode-works-left'>
              <button
                type='button'
                className='wode-back-btn'
                aria-label={t('topMenu.backToWorkspace')}
                title={t('topMenu.backToWorkspace')}
                onClick={onBack}
              >
                <ArrowLeft size={16} />
              </button>
              <h2 className='wode-works-title'>{t('topMenu.myWorks')}</h2>
              <div className='wode-filter-tabs'>
                {(
                  [
                    ['all', '全部'],
                    ['video', '视频'],
                    ['image', '图片'],
                    ['audio', '音频'],
                    ['inspiration', '灵感'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type='button'
                    className={`wode-filter-tab${filter === id ? ' active' : ''}`}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className='wode-date-wrap'>
                <button
                  type='button'
                  className='wode-date-btn'
                  onClick={() => setDateMenuOpen((value) => !value)}
                >
                  <Calendar size={13} />
                  <span>{dateLabel}</span>
                </button>
                {dateMenuOpen ? (
                  <div className='wode-date-menu'>
                    {(
                      [
                        ['all', '全部时间'],
                        ['7d', '最近 7 天'],
                        ['30d', '最近 30 天'],
                      ] as const
                    ).map(([range, label]) => (
                      <button
                        key={range}
                        type='button'
                        className={dateRange === range ? 'active' : undefined}
                        onClick={() => {
                          setDateRange(range)
                          setDateMenuOpen(false)
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <button
              type='button'
              className={`wode-batch-btn${batchMode ? ' active' : ''}`}
              onClick={() => {
                setBatchMode((value) => !value)
                setSelectedIds([])
              }}
            >
              <CheckSquare size={14} />
              <span>批量操作</span>
            </button>
          </div>

          {tipVisible ? (
            <div className='works-tip'>
              <span className='works-tip-star'>★</span>
              <span>
                温馨提示：本机演示作品保存在当前浏览器本地存储，清理缓存前请
                <b>及时下载</b>到本地保存。
              </span>
              <button
                type='button'
                className='works-tip-close'
                aria-label={t('common.close')}
                onClick={() => setTipVisible(false)}
              >
                <X size={12} />
              </button>
            </div>
          ) : null}

          {batchMode && selectedIds.length > 0 ? (
            <div className='wode-batch-bar'>
              <span>已选 {selectedIds.length} 项</span>
              <button
                type='button'
                className='site-msg-btn is-danger'
                onClick={() => {
                  const deletable = filteredWorks
                    .filter(
                      (item) =>
                        selectedIds.includes(item.id) && item.deletableAssetId
                    )
                    .map((item) => item.deletableAssetId as string)
                  if (deletable.length > 0) removeAssets(deletable)
                  setSelectedIds([])
                  setBatchMode(false)
                }}
              >
                <Trash2 size={12} />
                删除可清理项
              </button>
            </div>
          ) : null}

          <div className='wode-works-body'>
            {filteredWorks.length === 0 ? (
              <div className='wode-works-empty'>
                <Sparkles size={24} />
                <span>当前筛选下暂无作品</span>
              </div>
            ) : (
              <div className='wode-works-grid'>
                {filteredWorks.map((item) => {
                  const checked = selectedIds.includes(item.id)
                  return (
                    <div
                      key={item.id}
                      className={`wode-work-card${checked ? ' selected' : ''}`}
                      onClick={() => {
                        if (batchMode) toggleWorkSelect(item.id)
                      }}
                    >
                      <div className='wode-work-thumb'>
                        <ProfileWorkMedia item={item} />
                        <span className='wode-work-badge'>{item.kind}</span>
                        {batchMode ? (
                          <span
                            className={`zcxzq-checkmark${checked ? ' checked' : ''}`}
                          >
                            {checked ? <Check size={11} /> : null}
                          </span>
                        ) : null}
                      </div>
                      <div className='wode-work-meta'>
                        <span className='wode-work-name' title={item.title}>
                          {item.title}
                        </span>
                        {item.url ? (
                          <a
                            className='wode-work-dl'
                            href={item.url}
                            download={item.title}
                            aria-label={t('common.download')}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <Download size={13} />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>

        <aside className='profile-container'>
          <div className='profile-card'>
            <h3 className='profile-card-title'>{t('topMenu.personalInfo')}</h3>
            <div className='profile-user-row'>
              <div className='profile-avatar'>{avatarChar}</div>
              <div className='profile-nick-wrap'>
                {editingNick ? (
                  <div className='profile-nick-edit'>
                    <input
                      value={nickDraft}
                      maxLength={24}
                      placeholder={t('nav.localUser')}
                      onChange={(event) => setNickDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          setUserNickname(nickDraft)
                          setEditingNick(false)
                        }
                      }}
                    />
                    <button
                      type='button'
                      aria-label={t('common.save')}
                      onClick={() => {
                        setUserNickname(nickDraft)
                        setEditingNick(false)
                      }}
                    >
                      <Check size={13} />
                    </button>
                  </div>
                ) : (
                  <div className='profile-nick-display'>
                    <span>{displayNickname}</span>
                    {!privacyMode ? (
                      <button
                        type='button'
                        className='profile-nick-btn'
                        aria-label={t('common.edit')}
                        onClick={() => {
                          setNickDraft(userNickname)
                          setEditingNick(true)
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            <div className='profile-balance-row'>
              <span>{t('topMenu.computeBalance')}</span>
              <strong className='profile-balance-val'>
                ⚡ {privacyMode ? '🔒••••' : '10.24'}
              </strong>
            </div>

            <div className='profile-alert-row'>
              <label className='profile-switch'>
                <input
                  type='checkbox'
                  checked={lowBalanceAlert}
                  onChange={(event) => setLowBalanceAlert(event.target.checked)}
                />
                <span className='profile-switch-track' />
              </label>
              <div>
                <div className='profile-alert-title'>
                  {t('topMenu.lowBalanceAlert')}
                </div>
                <div className='profile-alert-desc'>
                  {t('topMenu.lowBalanceAlertDesc')}
                </div>
              </div>
            </div>

            <div className='profile-account-accordion'>
              <button
                type='button'
                className='profile-account-trigger'
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((value) => !value)}
              >
                <span className='profile-account-left'>
                  <SlidersHorizontal size={14} />
                  <span>{t('topMenu.accountManage')}</span>
                </span>
                <span className='profile-account-right'>
                  {accountOpen ? '收起' : '展开'}
                  {accountOpen ? (
                    <ChevronUp size={13} />
                  ) : (
                    <ChevronDown size={13} />
                  )}
                </span>
              </button>
              {accountOpen ? (
                <div className='profile-account-body'>
                  <div>演示身份：魔丸 AI 本地离线用户</div>
                  <div>数据命名空间：mowan-llm-demo-v1</div>
                  <div>不连接真实登录、支付或云同步服务</div>
                </div>
              ) : null}
            </div>
          </div>

          <div className='profile-card'>
            <h3 className='profile-card-title'>{t('topMenu.otherFeatures')}</h3>
            <div className='profile-other-grid'>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => onOpenPanel('openapi')}
              >
                <span className='profile-other-icon is-amber'>
                  <KeyRound size={15} />
                </span>
                <span>
                  <strong>API 密钥</strong>
                  <small>开放 API 接入说明</small>
                </span>
              </button>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => setInfoDialog('ledger')}
              >
                <span className='profile-other-icon is-blue'>
                  <Layers size={15} />
                </span>
                <span>
                  <strong>消费记录</strong>
                  <small>查看演示消费明细</small>
                </span>
              </button>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => onOpenTopModal('messages')}
              >
                <span className='profile-other-icon is-amber'>
                  <Bell size={15} />
                </span>
                <span>
                  <strong>{t('topMenu.messages')}</strong>
                  <small>查看账户通知</small>
                </span>
              </button>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => onOpenTopModal('support')}
              >
                <span className='profile-other-icon is-cyan'>
                  <Headphones size={15} />
                </span>
                <span>
                  <strong>{t('topMenu.onlineSupport')}</strong>
                  <small>联系在线客服</small>
                </span>
              </button>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => onOpenTopModal('manual')}
              >
                <span className='profile-other-icon is-purple'>
                  <BookOpen size={15} />
                </span>
                <span>
                  <strong>{t('topMenu.manual')}</strong>
                  <small>常见问题与指南</small>
                </span>
              </button>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => onOpenTopModal('feedback')}
              >
                <span className='profile-other-icon is-emerald'>
                  <MessageSquareText size={15} />
                </span>
                <span>
                  <strong>{t('topMenu.feedback')}</strong>
                  <small>提交 BUG 与建议</small>
                </span>
              </button>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => setInfoDialog('terms')}
              >
                <span className='profile-other-icon is-indigo'>
                  <FileText size={15} />
                </span>
                <span>
                  <strong>用户协议</strong>
                  <small>查看使用条款</small>
                </span>
              </button>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => setInfoDialog('privacy')}
              >
                <span className='profile-other-icon is-pink'>
                  <Shield size={15} />
                </span>
                <span>
                  <strong>隐私政策</strong>
                  <small>了解隐私保护</small>
                </span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      <Dialog
        open={infoDialog === 'ledger'}
        onOpenChange={(next) => {
          if (!next) setInfoDialog(null)
        }}
        initialFocus={false}
        title='消费记录（本地演示）'
        description='以下为本机模拟账本记录，不涉及真实资金或扣费。'
      >
        {ledger.length === 0 ? (
          <div className='site-msg-empty'>暂无演示消费记录</div>
        ) : (
          <div className='site-msg-list'>
            {ledger.slice(0, 20).map((entry) => (
              <div className='site-msg-card' key={entry.id}>
                <div className='site-msg-card-head'>
                  <div className='site-msg-card-title-col'>
                    <div className='site-msg-card-title'>{entry.reason}</div>
                    <div className='site-msg-card-time'>{entry.status}</div>
                  </div>
                  <span className='site-msg-tag'>
                    ⚡ {privacyMode ? '🔒••••' : entry.amount.toFixed(4)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Dialog>

      <Dialog
        open={infoDialog === 'terms' || infoDialog === 'privacy'}
        onOpenChange={(next) => {
          if (!next) setInfoDialog(null)
        }}
        initialFocus={false}
        title={
          infoDialog === 'terms'
            ? '魔丸 AI 用户协议（演示说明）'
            : '魔丸 AI 隐私政策（演示说明）'
        }
      >
        <p className='text-sm leading-relaxed opacity-85'>
          {infoDialog === 'terms'
            ? '当前站点为魔丸 AI 纯前端独立交互演示原型，所有模型响应、算力余额与消费明细均为本地模拟样例，不构成真实计费或服务协议。'
            : '当前演示原型的会话、设置、反馈与上传文件仅保存在您本机浏览器的 localStorage 与 IndexedDB 中，不会向任何外部服务器上传或同步。'}
        </p>
      </Dialog>
    </div>
  )
}
