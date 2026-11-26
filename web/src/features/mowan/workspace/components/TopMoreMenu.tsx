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
  Eye,
  EyeOff,
  Globe,
  Headphones,
  MessageSquareText,
  MonitorSmartphone,
  ShieldAlert,
  Sun,
  User,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { cn } from '@/lib/utils'

import { AUTHORIZED_TOP_MENU_ITEMS, WORKSPACE_LOCALE_ITEMS } from '../constants'
import type { AuthorizedTopMenuItemId, WorkspaceStoredLocale } from '../types'

export interface TopMoreMenuProps {
  privacyMode: boolean
  unreadMessageCount: number
  onSelectMenuItem: (item: AuthorizedTopMenuItemId) => void
  onChangeLocale: (stored: WorkspaceStoredLocale, uiCode: string) => void
}

const ITEM_CONFIG: Record<
  AuthorizedTopMenuItemId,
  {
    icon: LucideIcon
    labelKey: string
    descKey: string
    accentClass: string
  }
> = {
  profile: {
    icon: User,
    labelKey: 'workspace.menu.profile',
    descKey: 'workspace.menu.profileDesc',
    accentClass: 'text-sky-500 bg-sky-500/12',
  },
  devices: {
    icon: MonitorSmartphone,
    labelKey: 'workspace.menu.devices',
    descKey: 'workspace.menu.devicesDesc',
    accentClass: 'text-emerald-500 bg-emerald-500/12',
  },
  privacy: {
    icon: EyeOff,
    labelKey: 'workspace.menu.privacy',
    descKey: 'workspace.menu.privacyDesc',
    accentClass: 'text-cyan-500 bg-cyan-500/12',
  },
  theme: {
    icon: Sun,
    labelKey: 'workspace.menu.theme',
    descKey: 'workspace.menu.themeDesc',
    accentClass: 'text-amber-500 bg-amber-500/12',
  },
  support: {
    icon: Headphones,
    labelKey: 'workspace.menu.support',
    descKey: 'workspace.menu.supportDesc',
    accentClass: 'text-sky-500 bg-sky-500/12',
  },
  manual: {
    icon: BookOpen,
    labelKey: 'workspace.menu.manual',
    descKey: 'workspace.menu.manualDesc',
    accentClass: 'text-purple-500 bg-purple-500/12',
  },
  messages: {
    icon: Bell,
    labelKey: 'workspace.menu.messages',
    descKey: 'workspace.menu.messagesDesc',
    accentClass: 'text-amber-500 bg-amber-500/12',
  },
  complaint: {
    icon: ShieldAlert,
    labelKey: 'workspace.menu.complaint',
    descKey: 'workspace.menu.complaintDesc',
    accentClass: 'text-rose-500 bg-rose-500/12',
  },
  feedback: {
    icon: MessageSquareText,
    labelKey: 'workspace.menu.feedback',
    descKey: 'workspace.menu.feedbackDesc',
    accentClass: 'text-yellow-500 bg-yellow-500/12',
  },
}

/**
 * Top-right 4-dot action menu strictly enforcing the 9 authorized items (A4).
 */
export function TopMoreMenu(props: TopMoreMenuProps) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const currentUiLang = normalizeInterfaceLanguage(
    i18n.resolvedLanguage || i18n.language
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type='button'
            aria-label={t('workspace.menu.moreActionsAria')}
            className='border-border/70 bg-card/70 hover:bg-accent relative inline-flex size-9 items-center justify-center rounded-xl border transition-colors focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none'
          >
            <svg
              width='16'
              height='16'
              viewBox='0 0 18 18'
              fill='none'
              aria-hidden='true'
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
            {props.unreadMessageCount > 0 ? (
              <span
                data-testid='workspace-unread-dot'
                className='ring-background absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-rose-500 ring-2'
                aria-hidden='true'
              />
            ) : null}
          </button>
        }
      />
      <PopoverContent
        side='bottom'
        align='end'
        sideOffset={8}
        className='w-80 max-w-[calc(100vw-24px)] p-3'
      >
        {/* 7-Locale Quick Switcher in Top-Right More Panel (A2) */}
        <div className='border-border/60 bg-muted/30 mb-2.5 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5'>
          <span className='text-muted-foreground inline-flex items-center gap-1.5 text-xs'>
            <Globe className='size-3.5' aria-hidden='true' />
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
            className='border-border bg-background text-foreground rounded-md border px-2 py-0.5 text-xs outline-none'
          >
            {WORKSPACE_LOCALE_ITEMS.map((item) => (
              <option key={item.stored} value={item.uiCode}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        {/* Strictly ONLY the 9 authorized menu items */}
        <div
          role='menu'
          aria-label={t('workspace.menu.moreActionsAria')}
          data-testid='workspace-authorized-menu'
          className='space-y-1'
        >
          {AUTHORIZED_TOP_MENU_ITEMS.map((itemId) => {
            const cfg = ITEM_CONFIG[itemId]
            const IconComponent =
              itemId === 'privacy' && props.privacyMode ? Eye : cfg.icon

            return (
              <button
                key={itemId}
                type='button'
                role='menuitem'
                data-menu-id={itemId}
                onClick={() => {
                  setOpen(false)
                  props.onSelectMenuItem(itemId)
                }}
                className='hover:bg-accent flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors'
              >
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-lg',
                    cfg.accentClass
                  )}
                  aria-hidden='true'
                >
                  <IconComponent className='size-4' />
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='text-foreground flex items-center justify-between gap-2 text-xs font-semibold'>
                    <span>
                      {itemId === 'privacy' && props.privacyMode
                        ? t('workspace.menu.privacyActive')
                        : t(cfg.labelKey)}
                    </span>
                    {itemId === 'messages' && props.unreadMessageCount > 0 ? (
                      <span className='py-0.2 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white'>
                        {props.unreadMessageCount}
                      </span>
                    ) : null}
                  </span>
                  <span className='text-muted-foreground block truncate text-[11px]'>
                    {t(cfg.descKey)}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
