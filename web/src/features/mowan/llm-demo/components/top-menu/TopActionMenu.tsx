import {
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Headphones,
  Image as ImageIcon,
  MessageSquareText,
  MonitorSmartphone,
  Pipette,
  ShieldAlert,
  Sun,
  User,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'

import type { MessageKey } from '../../i18n/messages'
import { newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import type { AppearancePreset } from '../../types'
import { useT } from '../common'

export type TopMenuModalKind =
  | 'devices'
  | 'support'
  | 'manual'
  | 'messages'
  | 'complaint'
  | 'feedback'
  | 'bgImage'

const THEME_OPTIONS: Array<{
  id: AppearancePreset
  labelKey: MessageKey
  swatch: string
  split?: boolean
}> = [
  { id: 'dark', labelKey: 'topMenu.themeDark', swatch: '#14161c' },
  { id: 'light', labelKey: 'topMenu.themeLight', swatch: '#f8fafc' },
  { id: 'mint', labelKey: 'topMenu.themeMint', swatch: '#e6f4ea' },
  { id: 'sky', labelKey: 'topMenu.themeSky', swatch: '#e5f0fb' },
  {
    id: 'system',
    labelKey: 'topMenu.themeSystem',
    swatch: 'linear-gradient(135deg, #14161c 50%, #f8fafc 50%)',
    split: true,
  },
]

const CUSTOM_SWATCHES = [
  '#f7f1e1',
  '#fbebdd',
  '#fbe9ee',
  '#efeafb',
  '#e3f4f6',
  '#eef5df',
  '#f1eeea',
  '#eceff3',
]

function themeLabelKey(preset: AppearancePreset): MessageKey {
  const hit = THEME_OPTIONS.find((item) => item.id === preset)
  return hit ? hit.labelKey : 'topMenu.themeDark'
}

export function TopActionMenu({
  onOpenModal,
}: {
  onOpenModal: (modal: TopMenuModalKind) => void
}) {
  const { t } = useT()
  const privacyMode = useDemoStore((state) => state.privacyMode)
  const togglePrivacyMode = useDemoStore((state) => state.togglePrivacyMode)
  const appearanceTheme = useDemoStore((state) => state.appearanceTheme)
  const setAppearanceTheme = useDemoStore((state) => state.setAppearanceTheme)
  const customBgColor = useDemoStore((state) => state.customBgColor)
  const setCustomBgColor = useDemoStore((state) => state.setCustomBgColor)
  const setWorkspaceView = useDemoStore((state) => state.setWorkspaceView)
  const setToast = useDemoStore((state) => state.setToast)
  const unreadCount = useDemoStore(
    (state) => state.siteMessages.filter((item) => !item.read).length
  )

  const [open, setOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const themeBtnRef = useRef<HTMLButtonElement>(null)
  const themePopoverRef = useRef<HTMLDivElement>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)
  const [panelPos, setPanelPos] = useState({ top: 64, right: 16 })
  const [themePos, setThemePos] = useState({ top: 300, left: 960 })

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      setPanelPos({
        top: Math.round(rect.bottom + 10),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [open])

  useLayoutEffect(() => {
    if (!themeOpen || !themeBtnRef.current) return
    const update = () => {
      const rect = themeBtnRef.current?.getBoundingClientRect()
      if (!rect) return
      const popW = 232
      const popH = 340
      let left = Math.round(rect.left - 44)
      if (left + popW > window.innerWidth - 12) {
        left = window.innerWidth - popW - 12
      }
      if (left < 12) left = 12
      let top = Math.round(rect.bottom + 8)
      if (top + popH > window.innerHeight - 12) {
        top = Math.max(12, window.innerHeight - popH - 12)
      }
      setThemePos({ top, left })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [themeOpen])

  useEffect(() => {
    if (!open) {
      setThemeOpen(false)
      return
    }
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target) ||
        themePopoverRef.current?.contains(target)
      ) {
        return
      }
      setThemeOpen(false)
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (themeOpen) {
        setThemeOpen(false)
        themeBtnRef.current?.focus()
        return
      }
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, themeOpen])

  const accentStyle = (
    accent: string,
    soft: string,
    border: string,
    glow: string
  ) =>
    ({
      '--accent': accent,
      '--accent-soft': soft,
      '--accent-border': border,
      '--accent-glow': glow,
    }) as CSSProperties

  const handleTogglePrivacy = () => {
    const next = !privacyMode
    togglePrivacyMode()
    setOpen(false)
    setToast({
      id: newId('toast'),
      title: next ? t('topMenu.privacyOnToast') : t('topMenu.privacyOffToast'),
      variant: next ? 'success' : 'default',
    })
  }

  const openAndCloseMenu = (modal: TopMenuModalKind) => {
    setThemeOpen(false)
    setOpen(false)
    onOpenModal(modal)
  }

  const currentThemeName = t(themeLabelKey(appearanceTheme))

  return (
    <div className='action-menu-root'>
      <button
        ref={triggerRef}
        type='button'
        className={`action-menu-trigger${open ? ' is-open' : ''}`}
        aria-label={t('topMenu.moreActions')}
        aria-haspopup='menu'
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className='trigger-halo' aria-hidden='true' />
        <span className='trigger-icon-wrap' aria-hidden='true'>
          <svg
            className='trigger-icon'
            width='16'
            height='16'
            viewBox='0 0 18 18'
            fill='none'
          >
            <rect
              x='1.5'
              y='1.5'
              width='6'
              height='6'
              rx='2.2'
              fill='#00CAE0'
            />
            <rect
              x='10.5'
              y='1.5'
              width='6'
              height='6'
              rx='2.2'
              fill='#A855F7'
            />
            <rect
              x='1.5'
              y='10.5'
              width='6'
              height='6'
              rx='2.2'
              fill='#F59E0B'
            />
            <rect
              x='10.5'
              y='10.5'
              width='6'
              height='6'
              rx='2.2'
              fill='#10B981'
            />
          </svg>
        </span>
      </button>

      {open
        ? createPortal(
            <div
              ref={panelRef}
              className='action-menu-panel'
              role='dialog'
              aria-label={t('topMenu.moreActions')}
              style={{
                position: 'fixed',
                top: panelPos.top,
                right: panelPos.right,
              }}
            >
              <span className='panel-top-shimmer' aria-hidden='true' />
              <span className='panel-edge-glow' aria-hidden='true' />
              <div className='action-menu-scroll'>
                <section className='action-menu-section'>
                  <div className='action-menu-section-head'>
                    <span className='action-menu-section-bar is-account' />
                    <span className='action-menu-section-title'>
                      {t('topMenu.sectionAccount')}
                    </span>
                    <span className='action-menu-section-en'>ACCOUNT</span>
                  </div>
                  <div className='section-actions'>
                    <button
                      type='button'
                      className='menu-action-item menu-action-item-usercenter'
                      style={accentStyle(
                        '#00CAE0',
                        'rgba(0, 202, 224, 0.14)',
                        'rgba(0, 202, 224, 0.38)',
                        'rgba(0, 202, 224, 0.24)'
                      )}
                      onClick={() => {
                        setOpen(false)
                        setWorkspaceView('profile')
                      }}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <User size={16} />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.profile')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.profileDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      className='menu-action-item menu-action-item-devices'
                      style={accentStyle(
                        '#34D399',
                        'rgba(52, 211, 153, 0.14)',
                        'rgba(52, 211, 153, 0.38)',
                        'rgba(52, 211, 153, 0.24)'
                      )}
                      onClick={() => openAndCloseMenu('devices')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <MonitorSmartphone size={16} />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.devices')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.devicesDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      className={`menu-action-item menu-action-item-privacy${privacyMode ? ' is-active' : ''}`}
                      style={accentStyle(
                        '#38BDF8',
                        'rgba(56, 189, 248, 0.14)',
                        'rgba(56, 189, 248, 0.38)',
                        'rgba(56, 189, 248, 0.24)'
                      )}
                      onClick={handleTogglePrivacy}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        {privacyMode ? <Eye size={16} /> : <EyeOff size={16} />}
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {privacyMode
                            ? t('topMenu.privacyDisable')
                            : t('topMenu.privacyEnable')}
                        </span>
                        <span className='menu-action-desc'>
                          {privacyMode
                            ? t('topMenu.privacyDisableDesc')
                            : t('topMenu.privacyEnableDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      ref={themeBtnRef}
                      type='button'
                      className={`menu-action-item menu-action-item-locale${themeOpen ? ' is-active' : ''}`}
                      aria-haspopup='listbox'
                      aria-expanded={themeOpen}
                      style={accentStyle(
                        '#FACC15',
                        'rgba(250, 204, 21, 0.14)',
                        'rgba(250, 204, 21, 0.4)',
                        'rgba(250, 204, 21, 0.24)'
                      )}
                      onClick={() => setThemeOpen((value) => !value)}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <Sun size={16} />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.theme')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.themeCurrent', {
                            name: currentThemeName,
                          })}
                        </span>
                      </span>
                      <ChevronRight
                        className='menu-action-chevron'
                        size={13}
                        aria-hidden='true'
                      />
                    </button>
                  </div>
                </section>

                <section className='action-menu-section'>
                  <div className='action-menu-section-head'>
                    <span className='action-menu-section-bar is-support' />
                    <span className='action-menu-section-title'>
                      {t('topMenu.sectionSupport')}
                    </span>
                    <span className='action-menu-section-en'>SUPPORT</span>
                  </div>
                  <div className='section-actions'>
                    <button
                      type='button'
                      className='menu-action-item menu-action-item-service'
                      style={accentStyle(
                        '#00CAE0',
                        'rgba(0, 202, 224, 0.14)',
                        'rgba(0, 202, 224, 0.38)',
                        'rgba(0, 202, 224, 0.24)'
                      )}
                      onClick={() => openAndCloseMenu('support')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <Headphones size={16} />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.support')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.supportDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      className='menu-action-item menu-action-item-manual'
                      style={accentStyle(
                        '#A855F7',
                        'rgba(168, 85, 247, 0.14)',
                        'rgba(168, 85, 247, 0.38)',
                        'rgba(168, 85, 247, 0.24)'
                      )}
                      onClick={() => openAndCloseMenu('manual')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <BookOpen size={16} />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.manual')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.manualDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      className='menu-action-item menu-action-item-message'
                      style={accentStyle(
                        '#F59E0B',
                        'rgba(245, 158, 11, 0.14)',
                        'rgba(245, 158, 11, 0.38)',
                        'rgba(245, 158, 11, 0.24)'
                      )}
                      onClick={() => openAndCloseMenu('messages')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <Bell size={16} />
                        {unreadCount > 0 ? (
                          <span
                            className='menu-action-dot'
                            aria-hidden='true'
                          />
                        ) : null}
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.messages')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.messagesDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      className='menu-action-item menu-action-item-complaint'
                      style={accentStyle(
                        '#EF4444',
                        'rgba(239, 68, 68, 0.14)',
                        'rgba(239, 68, 68, 0.38)',
                        'rgba(239, 68, 68, 0.24)'
                      )}
                      onClick={() => openAndCloseMenu('complaint')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <ShieldAlert size={16} />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.complaint')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.complaintDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      className='menu-action-item menu-action-item-feedback'
                      style={accentStyle(
                        '#EAB308',
                        'rgba(234, 179, 8, 0.14)',
                        'rgba(234, 179, 8, 0.38)',
                        'rgba(234, 179, 8, 0.24)'
                      )}
                      onClick={() => openAndCloseMenu('feedback')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <MessageSquareText size={16} />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('topMenu.feedback')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('topMenu.feedbackDesc')}
                        </span>
                      </span>
                    </button>
                  </div>
                </section>
              </div>
            </div>,
            document.body
          )
        : null}

      {open && themeOpen
        ? createPortal(
            <div
              ref={themePopoverRef}
              className='zhu-ti-xia-la-mian'
              style={{
                position: 'fixed',
                top: themePos.top,
                left: themePos.left,
              }}
            >
              <div
                className='zhu-ti-xia-la-lie'
                role='listbox'
                aria-label={t('topMenu.theme')}
              >
                {THEME_OPTIONS.map((option) => {
                  const active = !customBgColor && appearanceTheme === option.id
                  return (
                    <button
                      key={option.id}
                      type='button'
                      role='option'
                      aria-selected={active}
                      className={`zhu-ti-xia-la-xiang${active ? ' active' : ''}`}
                      onClick={() => {
                        setCustomBgColor(null)
                        setAppearanceTheme(option.id)
                      }}
                    >
                      <span
                        className='zhu-ti-xia-la-se'
                        style={{ background: option.swatch }}
                        aria-hidden='true'
                      />
                      <span className='zhu-ti-xia-la-ming'>
                        {t(option.labelKey)}
                      </span>
                      {active ? (
                        <Check
                          size={14}
                          className='zhu-ti-xia-la-check'
                          aria-hidden='true'
                        />
                      ) : null}
                    </button>
                  )
                })}
              </div>

              <div className='zhu-ti-xia-la-zi-ding-yi'>
                <div className='zhu-ti-xia-la-sub-title'>
                  <span>{t('topMenu.customBgColor')}</span>
                  {customBgColor ? (
                    <button
                      type='button'
                      className='zhu-ti-xia-la-reset'
                      onClick={() => setCustomBgColor(null)}
                    >
                      {t('common.reset')}
                    </button>
                  ) : null}
                </div>
                <div className='zhu-ti-xia-la-se-ban'>
                  {CUSTOM_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type='button'
                      className={`zhu-ti-xia-la-swatch${customBgColor === hex ? ' active' : ''}`}
                      style={{ background: hex }}
                      aria-label={hex}
                      onClick={() => {
                        setAppearanceTheme('light')
                        setCustomBgColor(hex)
                      }}
                    />
                  ))}
                  <button
                    type='button'
                    className='zhu-ti-xia-la-qu-se'
                    aria-label={t('topMenu.customBgColor')}
                    onClick={() => colorInputRef.current?.click()}
                  >
                    <Pipette size={13} />
                    <input
                      ref={colorInputRef}
                      type='color'
                      value={customBgColor ?? '#f7f1e1'}
                      aria-label={t('topMenu.customBgColor')}
                      onChange={(event) => {
                        setAppearanceTheme('light')
                        setCustomBgColor(event.target.value)
                      }}
                    />
                  </button>
                </div>
              </div>

              <button
                type='button'
                className='zhu-ti-xia-la-bei-jing'
                onClick={() => openAndCloseMenu('bgImage')}
              >
                <span className='zhu-ti-xia-la-bj-icon' aria-hidden='true'>
                  <ImageIcon size={15} />
                </span>
                <span className='zhu-ti-xia-la-bj-text'>
                  <strong>{t('topMenu.bgImage')}</strong>
                  <small>{t('topMenu.bgImageDesc')}</small>
                </span>
                <ChevronRight size={13} aria-hidden='true' />
              </button>
            </div>,
            document.body
          )
        : null}
    </div>
  )
}
