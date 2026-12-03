/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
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
import { useTranslation } from 'react-i18next'

import { normalizeInterfaceLanguage } from '@/i18n/languages'

import {
  WORKSPACE_LIGHT_SWATCHES,
  WORKSPACE_LOCALE_ITEMS,
  WORKSPACE_THEME_PRESETS,
} from '../constants'
import type {
  AuthorizedTopMenuItemId,
  UserPrefs,
  WorkspaceStoredLocale,
  WorkspaceThemePreset,
} from '../types'

export interface TopMoreMenuProps {
  prefs: UserPrefs
  privacyMode: boolean
  unreadMessageCount: number
  onSelectMenuItem: (item: AuthorizedTopMenuItemId) => void
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void
  onChangeLocale: (stored: WorkspaceStoredLocale, uiCode: string) => void
  onOpenBgImage?: () => void
}

function accentStyle(
  accent: string,
  soft: string,
  border: string,
  glow: string
): CSSProperties {
  return {
    '--accent': accent,
    '--accent-soft': soft,
    '--accent-border': border,
    '--accent-glow': glow,
  } as CSSProperties
}

function swatchForPreset(id: WorkspaceThemePreset): string {
  switch (id) {
    case 'dark':
      return '#14161c'
    case 'light':
      return '#f8fafc'
    case 'mint':
      return '#e6f4ea'
    case 'sky':
      return '#e5f0fb'
    default:
      return 'linear-gradient(135deg, #14161c 50%, #f8fafc 50%)'
  }
}

/**
 * Prototype-exact top-right 4-color grid trigger + floating frosted dual-column action
 * menu strictly enforcing the 9 authorized items (`ACCOUNT` 4 + `SUPPORT` 5), plus the
 * prototype secondary theme/color popover and compact 7-locale switcher (A2/A4).
 */
export function TopMoreMenu(props: TopMoreMenuProps) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const themeBtnRef = useRef<HTMLButtonElement>(null)
  const themePopoverRef = useRef<HTMLDivElement>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)

  const [panelPos, setPanelPos] = useState({ top: 64, right: 16 })
  const [themePos, setThemePos] = useState({ top: 300, left: 960 })

  const currentUiLang = normalizeInterfaceLanguage(
    i18n.resolvedLanguage || i18n.language
  )

  const activePresetObj =
    WORKSPACE_THEME_PRESETS.find((p) => p.id === props.prefs.theme_preset) ??
    WORKSPACE_THEME_PRESETS[0]
  const currentThemeName = t(activePresetObj.labelKey)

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
    let raf = 0
    const update = () => {
      const rect = themeBtnRef.current?.getBoundingClientRect()
      if (!rect) return
      const popW = themePopoverRef.current?.offsetWidth || 232
      const popH = themePopoverRef.current?.offsetHeight || 340
      let left = Math.round(rect.left - 44)
      if (left + popW > window.innerWidth - 12) {
        left = window.innerWidth - popW - 12
      }
      if (left < 12) left = 12
      let top = Math.round(rect.bottom + 8)
      if (top + popH > window.innerHeight - 12) {
        const aboveTop = Math.round(rect.top - popH - 8)
        top =
          aboveTop >= 12
            ? aboveTop
            : Math.max(12, window.innerHeight - popH - 12)
      }
      setThemePos({ top, left })
    }
    update()
    raf = window.requestAnimationFrame(update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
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

  const selectItem = (item: AuthorizedTopMenuItemId) => {
    setThemeOpen(false)
    setOpen(false)
    props.onSelectMenuItem(item)
  }

  return (
    <div className='action-menu-root'>
      <button
        ref={triggerRef}
        type='button'
        className={`action-menu-trigger${open ? ' is-open' : ''}`}
        aria-label={t('workspace.menu.moreActionsAria')}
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
        {props.unreadMessageCount > 0 ? (
          <span
            data-testid='workspace-unread-dot'
            className='ws-unread-dot'
            aria-hidden='true'
          />
        ) : null}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              className='action-menu-panel'
              role='dialog'
              aria-label={t('workspace.menu.moreActionsAria')}
              style={{
                position: 'fixed',
                top: panelPos.top,
                right: panelPos.right,
              }}
            >
              <span className='panel-top-shimmer' aria-hidden='true' />
              <span className='panel-edge-glow' aria-hidden='true' />
              <div
                className='action-menu-scroll'
                role='menu'
                data-testid='workspace-authorized-menu'
                aria-label={t('workspace.menu.moreActionsAria')}
              >
                {/* Section 1: ACCOUNT (4 authorized items) */}
                <section className='action-menu-section'>
                  <div className='action-menu-section-head'>
                    <span className='action-menu-section-bar is-account' />
                    <span className='action-menu-section-title'>
                      {t('workspace.menu.sectionAccount')}
                    </span>
                    <span className='action-menu-section-en'>ACCOUNT</span>
                  </div>
                  <div className='section-actions'>
                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='profile'
                      className='menu-action-item menu-action-item-usercenter'
                      style={accentStyle(
                        '#00CAE0',
                        'rgba(0, 202, 224, 0.14)',
                        'rgba(0, 202, 224, 0.38)',
                        'rgba(0, 202, 224, 0.24)'
                      )}
                      onClick={() => selectItem('profile')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <User size={16} aria-hidden='true' />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.profile')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.profileDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='devices'
                      className='menu-action-item menu-action-item-devices'
                      style={accentStyle(
                        '#34D399',
                        'rgba(52, 211, 153, 0.14)',
                        'rgba(52, 211, 153, 0.38)',
                        'rgba(52, 211, 153, 0.24)'
                      )}
                      onClick={() => selectItem('devices')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <MonitorSmartphone size={16} aria-hidden='true' />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.devices')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.devicesDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='privacy'
                      className={`menu-action-item menu-action-item-privacy${props.privacyMode ? ' is-active' : ''}`}
                      style={accentStyle(
                        '#38BDF8',
                        'rgba(56, 189, 248, 0.14)',
                        'rgba(56, 189, 248, 0.38)',
                        'rgba(56, 189, 248, 0.24)'
                      )}
                      onClick={() => selectItem('privacy')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        {props.privacyMode ? (
                          <Eye size={16} aria-hidden='true' />
                        ) : (
                          <EyeOff size={16} aria-hidden='true' />
                        )}
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {props.privacyMode
                            ? t('workspace.menu.privacyActive')
                            : t('workspace.menu.privacy')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.privacyDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      ref={themeBtnRef}
                      type='button'
                      role='menuitem'
                      data-menu-id='theme'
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
                        <Sun size={16} aria-hidden='true' />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.theme')}
                        </span>
                        <span className='menu-action-desc'>
                          {currentThemeName}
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

                {/* Section 2: SUPPORT (5 authorized items -> 9 total strictly!) */}
                <section className='action-menu-section'>
                  <div className='action-menu-section-head'>
                    <span className='action-menu-section-bar is-support' />
                    <span className='action-menu-section-title'>
                      {t('workspace.menu.sectionSupport')}
                    </span>
                    <span className='action-menu-section-en'>SUPPORT</span>
                  </div>
                  <div className='section-actions'>
                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='support'
                      className='menu-action-item menu-action-item-service'
                      style={accentStyle(
                        '#00CAE0',
                        'rgba(0, 202, 224, 0.14)',
                        'rgba(0, 202, 224, 0.38)',
                        'rgba(0, 202, 224, 0.24)'
                      )}
                      onClick={() => selectItem('support')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <Headphones size={16} aria-hidden='true' />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.support')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.supportDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='manual'
                      className='menu-action-item menu-action-item-manual'
                      style={accentStyle(
                        '#A855F7',
                        'rgba(168, 85, 247, 0.14)',
                        'rgba(168, 85, 247, 0.38)',
                        'rgba(168, 85, 247, 0.24)'
                      )}
                      onClick={() => selectItem('manual')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <BookOpen size={16} aria-hidden='true' />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.manual')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.manualDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='messages'
                      className='menu-action-item menu-action-item-message'
                      style={accentStyle(
                        '#F59E0B',
                        'rgba(245, 158, 11, 0.14)',
                        'rgba(245, 158, 11, 0.38)',
                        'rgba(245, 158, 11, 0.24)'
                      )}
                      onClick={() => selectItem('messages')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <Bell size={16} aria-hidden='true' />
                        {props.unreadMessageCount > 0 ? (
                          <span
                            className='menu-action-dot'
                            aria-hidden='true'
                          />
                        ) : null}
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.messages')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.messagesDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='complaint'
                      className='menu-action-item menu-action-item-complaint'
                      style={accentStyle(
                        '#EF4444',
                        'rgba(239, 68, 68, 0.14)',
                        'rgba(239, 68, 68, 0.38)',
                        'rgba(239, 68, 68, 0.24)'
                      )}
                      onClick={() => selectItem('complaint')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <ShieldAlert size={16} aria-hidden='true' />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.complaint')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.complaintDesc')}
                        </span>
                      </span>
                    </button>

                    <button
                      type='button'
                      role='menuitem'
                      data-menu-id='feedback'
                      className='menu-action-item menu-action-item-feedback'
                      style={accentStyle(
                        '#EAB308',
                        'rgba(234, 179, 8, 0.14)',
                        'rgba(234, 179, 8, 0.38)',
                        'rgba(234, 179, 8, 0.24)'
                      )}
                      onClick={() => selectItem('feedback')}
                    >
                      <span
                        className='menu-action-top-bar'
                        aria-hidden='true'
                      />
                      <span className='menu-action-icon-wrap'>
                        <MessageSquareText size={16} aria-hidden='true' />
                      </span>
                      <span className='menu-action-text'>
                        <span className='menu-action-label'>
                          {t('workspace.menu.feedback')}
                        </span>
                        <span className='menu-action-desc'>
                          {t('workspace.menu.feedbackDesc')}
                        </span>
                      </span>
                    </button>
                  </div>
                </section>

                {/* 7-Locale Quick Switcher Footer Strip (A2) */}
                <div className='action-menu-locale-bar'>
                  <span className='inline-flex items-center gap-1.5'>
                    <Globe size={13} aria-hidden='true' />
                    <span>{t('workspace.locale.label')}</span>
                  </span>
                  <select
                    aria-label={t('workspace.locale.label')}
                    value={currentUiLang}
                    onChange={(event) => {
                      const found = WORKSPACE_LOCALE_ITEMS.find(
                        (item) => item.uiCode === event.target.value
                      )
                      if (found) {
                        props.onChangeLocale(found.stored, found.uiCode)
                      }
                    }}
                  >
                    {WORKSPACE_LOCALE_ITEMS.map((item) => (
                      <option key={item.stored} value={item.uiCode}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* Prototype Secondary Theme & Custom Background Color Floating Popover */}
      {open && themeOpen && typeof document !== 'undefined'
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
                aria-label={t('workspace.menu.theme')}
              >
                {WORKSPACE_THEME_PRESETS.map((option) => {
                  const active =
                    !props.prefs.custom_bg_color &&
                    props.prefs.theme_preset === option.id
                  return (
                    <button
                      key={option.id}
                      type='button'
                      role='option'
                      aria-selected={active}
                      className={`zhu-ti-xia-la-xiang${active ? ' active' : ''}`}
                      onClick={() => {
                        props.onUpdatePrefs({
                          theme_preset: option.id,
                          custom_bg_color: '',
                        })
                      }}
                    >
                      <span
                        className='zhu-ti-xia-la-se'
                        style={{ background: swatchForPreset(option.id) }}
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
                  <span>{t('workspace.theme.customColorLabel')}</span>
                  {props.prefs.custom_bg_color ? (
                    <button
                      type='button'
                      className='zhu-ti-xia-la-reset'
                      onClick={() =>
                        props.onUpdatePrefs({ custom_bg_color: '' })
                      }
                    >
                      {t('workspace.common.reset')}
                    </button>
                  ) : null}
                </div>
                <div className='zhu-ti-xia-la-se-ban'>
                  {WORKSPACE_LIGHT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type='button'
                      className={`zhu-ti-xia-la-swatch${props.prefs.custom_bg_color === hex ? ' active' : ''}`}
                      style={{ background: hex }}
                      aria-label={hex}
                      onClick={() =>
                        props.onUpdatePrefs({
                          custom_bg_color: hex,
                        })
                      }
                    />
                  ))}
                  <button
                    type='button'
                    className='zhu-ti-xia-la-qu-se'
                    aria-label={t('workspace.theme.customColorLabel')}
                    onClick={() => colorInputRef.current?.click()}
                  >
                    <Pipette size={13} aria-hidden='true' />
                    <input
                      ref={colorInputRef}
                      type='color'
                      value={props.prefs.custom_bg_color || '#f7f1e1'}
                      aria-label={t('workspace.theme.customColorLabel')}
                      onChange={(event) =>
                        props.onUpdatePrefs({
                          custom_bg_color: event.target.value,
                        })
                      }
                    />
                  </button>
                </div>
              </div>

              <button
                type='button'
                className='zhu-ti-xia-la-bei-jing'
                onClick={() => {
                  setThemeOpen(false)
                  setOpen(false)
                  if (props.onOpenBgImage) {
                    props.onOpenBgImage()
                  } else {
                    props.onSelectMenuItem('theme')
                  }
                }}
              >
                <span className='zhu-ti-xia-la-bj-icon' aria-hidden='true'>
                  <ImageIcon size={15} />
                </span>
                <span className='zhu-ti-xia-la-bj-text'>
                  <strong>{t('workspace.theme.bgImageSection')}</strong>
                  <small>{t('workspace.theme.bgSectionLabel')}</small>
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
