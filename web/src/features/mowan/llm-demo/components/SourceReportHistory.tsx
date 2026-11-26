import {
  Check,
  CirclePause,
  History,
  MoreHorizontal,
  PanelLeftClose,
  Pin,
  PinOff,
  Plus,
  Search,
  Pencil,
  Trash2,
  TriangleAlert,
  LoaderCircle,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { toIntlLocale } from '@/i18n/languages'

import { deleteAgentRunWithTasks as deleteRun } from '../lib/task-engine'
import { type AgentRun, useDemoStore } from '../store'
import { useT } from './common'
import { Dialog } from './dialog'

import '../source-report-frame.css'
import '../source-report-menu.css'

const scope = { 'data-v-1a0ff92c': '' }
const frame = { 'data-v-fa8234c7': '' }

export function SourceReportHistory({
  runs,
  selectedId,
  onCreate,
  onSelect,
  onClose,
  closed,
}: {
  runs: AgentRun[]
  selectedId: string | null
  onCreate: () => void
  onSelect: (id: string) => void
  onClose: () => void
  closed: boolean
}) {
  const { t, n, language } = useT()
  const updateRun = useDemoStore((state) => state.updateAgentRun)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState<AgentRun | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const editingRef = useRef<string | null>(null)
  const [limit, setLimit] = useState(30)
  const titleOf = (run: AgentRun) =>
    run.reportMeta?.title ||
    run.input.trim().split(String.fromCharCode(10))[0] ||
    t('agent.baoGaoYanDu.ceLan.weiMingMing')
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(query.trim())
      setLimit(30)
    }, 320)
    return () => window.clearTimeout(timer)
  }, [query])
  useEffect(() => {
    if (!editing) return
    const frameId = requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.select()
    })
    return () => cancelAnimationFrame(frameId)
  }, [editing])
  const saveName = (run: AgentRun) => {
    if (editingRef.current !== run.id) return
    editingRef.current = null
    setEditing(null)
    if (name.trim()) {
      updateRun(run.id, {
        reportMeta: {
          title: name.trim(),
          pinned: run.reportMeta?.pinned ?? false,
        },
      })
    }
  }
  const filtered = runs
    .filter((run) =>
      titleOf(run).toLocaleLowerCase().includes(search.toLocaleLowerCase())
    )
    .slice(0, limit)
  const groups = [
    { pinned: true, label: 'agent.baoGaoYanDu.ceLan.yiZhiDing', Icon: Pin },
    { pinned: false, label: 'agent.baoGaoYanDu.ceLan.zuiJin', Icon: History },
  ] as const
  const relativeTime = (createdAt: number) => {
    const seconds = Math.max(0, (Date.now() - createdAt) / 1000)
    if (seconds < 60) return t('agent.baoGaoYanDu.ceLan.shi.gangGang')
    if (seconds < 3600) {
      return t('agent.baoGaoYanDu.ceLan.shi.fenZhong', {
        n: n(Math.floor(seconds / 60)),
      })
    }
    if (seconds < 86400) {
      return t('agent.baoGaoYanDu.ceLan.shi.xiaoShi', {
        n: n(Math.floor(seconds / 3600)),
      })
    }
    return new Date(createdAt).toLocaleDateString(toIntlLocale(language), {
      month: '2-digit',
      day: '2-digit',
    })
  }
  return (
    <div className='bgyd-ce' {...frame} inert={closed}>
      <aside className='xmcl' {...scope}>
        <header className='xmcl-tou' {...scope}>
          <div className='xmcl-pai' {...scope}>
            <img
              className='pai-tu'
              src='/llm-demo/source/baogaoyandu.svg'
              alt=''
              aria-hidden='true'
              {...scope}
            />
            <div className='pai-wen' {...scope}>
              <strong {...scope}>
                {t('agent.baoGaoYanDu.ruKou.mingCheng')}
              </strong>
              <small {...scope}>{t('agent.baoGaoYanDu.ceLan.fuBiaoTi')}</small>
            </div>
          </div>
          <button
            type='button'
            className='xmcl-guan'
            aria-label={t('agent.baoGaoYanDu.ceLan.shouQi')}
            onClick={onClose}
            {...scope}
          >
            <PanelLeftClose size={16} strokeWidth={1.5} absoluteStrokeWidth />
          </button>
        </header>
        <button
          type='button'
          className='xmcl-xinjian'
          onClick={onCreate}
          {...scope}
        >
          <Plus size={15} strokeWidth={1.5} absoluteStrokeWidth />
          <span {...scope}>{t('agent.baoGaoYanDu.ceLan.xinJian')}</span>
          <kbd {...scope}>N</kbd>
        </button>
        <label className='xmcl-sou' {...scope}>
          <Search size={14} strokeWidth={1.5} absoluteStrokeWidth />
          <input
            type='search'
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={40}
            placeholder={t('agent.baoGaoYanDu.ceLan.souSuo')}
            aria-label={t('agent.baoGaoYanDu.ceLan.souSuo')}
            {...scope}
          />
        </label>
        <div className='xmcl-lie' role='list' {...scope}>
          {filtered.length ? (
            groups.map(({ pinned, label, Icon }) => {
              const items = filtered.filter(
                (run) => Boolean(run.reportMeta?.pinned) === pinned
              )
              if (!items.length) return null
              return (
                <div key={label} {...scope}>
                  <div className='zu-biao' {...scope}>
                    <Icon size={11} strokeWidth={1.5} absoluteStrokeWidth />
                    <span {...scope}>{t(label)}</span>
                    <i className='zu-xian' {...scope} />
                    <span className='zu-shu' {...scope}>
                      {String(items.length).padStart(2, '0')}
                    </span>
                  </div>
                  {items.map((run) => {
                    let status = 'daiqueren'
                    let statusLabel = t('agent.baoGaoYanDu.ceLan.zt.daiQueRen')
                    let StatusIcon = CirclePause
                    if (run.status === 'complete') {
                      status = 'wancheng'
                      statusLabel = t('agent.baoGaoYanDu.ceLan.zt.wanCheng')
                      StatusIcon = Check
                    } else if (run.status === 'error') {
                      status = 'shibai'
                      statusLabel = t('agent.baoGaoYanDu.ceLan.zt.shiBai')
                      StatusIcon = TriangleAlert
                    } else if (run.automatic) {
                      status = 'yunxing'
                      statusLabel = t('task.status.running')
                      StatusIcon = LoaderCircle
                    }
                    const title = titleOf(run)
                    return (
                      <div
                        role='listitem'
                        tabIndex={0}
                        className={`xm zt-${status} ${selectedId === run.id ? 'is-xuan' : ''} ${editing === run.id ? 'is-bianji' : ''}`}
                        key={run.id}
                        onClick={() => {
                          if (editing !== run.id) onSelect(run.id)
                        }}
                        onKeyDown={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            event.key === 'Enter'
                          ) {
                            onSelect(run.id)
                          }
                        }}
                        {...scope}
                      >
                        <span className='xm-huan' aria-hidden='true' {...scope}>
                          <svg viewBox='0 0 36 36' {...scope}>
                            <circle
                              className='h-di'
                              cx={18}
                              cy={18}
                              r={15}
                              {...scope}
                            />
                            <circle
                              className='h-jin'
                              cx={18}
                              cy={18}
                              r={15}
                              style={{
                                strokeDashoffset:
                                  94.25 *
                                  (1 -
                                    (run.status === 'complete'
                                      ? 1
                                      : Math.min(1, run.stage / 5))),
                              }}
                              {...scope}
                            />
                          </svg>
                          <span className='h-nei' {...scope}>
                            <StatusIcon
                              size={13}
                              strokeWidth={1.5}
                              absoluteStrokeWidth
                            />
                          </span>
                        </span>
                        <div className='xm-ti' {...scope}>
                          {editing === run.id ? (
                            <input
                              className='xm-shuru'
                              ref={input}
                              value={name}
                              onChange={(event) => setName(event.target.value)}
                              maxLength={60}
                              aria-label={t(
                                'agent.baoGaoYanDu.ceLan.chongMingMing'
                              )}
                              onClick={(event) => event.stopPropagation()}
                              onBlur={() => saveName(run)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault()
                                  saveName(run)
                                }
                                if (event.key === 'Escape') {
                                  event.preventDefault()
                                  editingRef.current = null
                                  setEditing(null)
                                }
                              }}
                              {...scope}
                            />
                          ) : (
                            <span className='xm-hang' {...scope}>
                              <span
                                className='xm-ming'
                                title={title}
                                {...scope}
                              >
                                {title}
                              </span>
                            </span>
                          )}
                          <span className='xm-yuan' {...scope}>
                            <span className='xm-zt' {...scope}>
                              {statusLabel}
                            </span>
                            <span className='xm-dian' {...scope}>
                              ·
                            </span>
                            <span {...scope}>
                              {t('agent.baoGaoYanDu.ceLan.wenDangShu', {
                                n: n(run.materialIds?.length ?? 0),
                              })}
                            </span>
                            <span className='xm-dian' {...scope}>
                              ·
                            </span>
                            <span className='xm-shi' {...scope}>
                              {relativeTime(run.createdAt)}
                            </span>
                          </span>
                        </div>
                        {pinned ? (
                          <Pin
                            className='xm-ding'
                            size={11}
                            strokeWidth={1.5}
                            absoluteStrokeWidth
                            aria-hidden='true'
                            {...scope}
                          />
                        ) : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <button
                                type='button'
                                className='xm-geng'
                                aria-label={t(
                                  'agent.baoGaoYanDu.ceLan.gengDuo'
                                )}
                                onClick={(event) => event.stopPropagation()}
                                {...scope}
                              />
                            }
                          >
                            <MoreHorizontal
                              size={15}
                              strokeWidth={1.5}
                              absoluteStrokeWidth
                            />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            className='xmcl-caidan report-project-menu'
                            align='end'
                            onClick={(event) => event.stopPropagation()}
                          >
                            <DropdownMenuItem
                              render={<button type='button' />}
                              nativeButton
                              onClick={() => {
                                editingRef.current = run.id
                                setEditing(run.id)
                                setName(title)
                              }}
                            >
                              <Pencil size={14} />
                              {t('agent.baoGaoYanDu.ceLan.chongMingMing')}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              render={<button type='button' />}
                              nativeButton
                              onClick={() =>
                                updateRun(run.id, {
                                  reportMeta: { title, pinned: !pinned },
                                })
                              }
                            >
                              {pinned ? (
                                <PinOff size={14} />
                              ) : (
                                <Pin size={14} />
                              )}
                              {t(
                                pinned
                                  ? 'agent.baoGaoYanDu.ceLan.quXiaoZhiDing'
                                  : 'agent.baoGaoYanDu.ceLan.zhiDing'
                              )}
                            </DropdownMenuItem>
                            <i className='cd-fen' />
                            <DropdownMenuItem
                              render={<button type='button' />}
                              nativeButton
                              className='cd-shan'
                              disabled={
                                run.automatic && run.status === 'pending'
                              }
                              title={
                                run.automatic && run.status === 'pending'
                                  ? t('agent.baoGaoYanDu.ceLan.shanChuYunXing')
                                  : undefined
                              }
                              onClick={() => setDeleting(run)}
                            >
                              <Trash2 size={14} />
                              {t('agent.baoGaoYanDu.ceLan.shanChu')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    )
                  })}
                </div>
              )
            })
          ) : (
            <div className='xmcl-kong' {...scope}>
              <img
                src='/llm-demo/source/report/kong_xiangmu.webp'
                alt=''
                aria-hidden='true'
                {...scope}
              />
              <p {...scope}>
                {t(
                  search
                    ? 'agent.baoGaoYanDu.ceLan.wuSouSuoJieGuo'
                    : 'agent.baoGaoYanDu.ceLan.kong'
                )}
              </p>
              {!search ? (
                <small {...scope}>
                  {t('agent.baoGaoYanDu.ceLan.kongTiShi')}
                </small>
              ) : null}
            </div>
          )}
          {runs.length > limit ? (
            <button
              type='button'
              className='xmcl-jiazai'
              onClick={() => setLimit((current) => current + 30)}
              {...scope}
            >
              {t('agent.baoGaoYanDu.ceLan.jiaZaiGengDuo')}
            </button>
          ) : null}
        </div>
        <footer className='xmcl-di' {...scope}>
          <span className='di-ma' {...scope}>
            REV.LOCAL
          </span>
          <span className='di-xian' {...scope} />
          <span {...scope}>
            {t('agent.baoGaoYanDu.ceLan.gongXiangMu', { n: n(runs.length) })}
          </span>
        </footer>
      </aside>
      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={t('agent.baoGaoYanDu.ceLan.shanChuBiaoTi')}
        description={t('agent.baoGaoYanDu.ceLan.shanChuNeiRong', {
          name: deleting ? titleOf(deleting) : '',
        })}
        footer={
          <>
            <button
              type='button'
              className='secondary-button'
              onClick={() => setDeleting(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type='button'
              className='primary-button'
              onClick={() => {
                if (deleting) {
                  deleteRun(deleting.id)
                  if (selectedId === deleting.id) onCreate()
                }
                setDeleting(null)
              }}
            >
              {t('agent.baoGaoYanDu.ceLan.shanChu')}
            </button>
          </>
        }
      >
        <span />
      </Dialog>
    </div>
  )
}
