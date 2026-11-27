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
import type { StudioCategory, StudioTaskItem } from './types'

export const STUDIO_TASK_ACTION_EVENT = 'mowan-workspace:studio-task-action'

export interface StudioTaskActionDetail {
  action: 'reedit' | 'regenerate'
  category: StudioCategory
  task: StudioTaskItem
}

export function dispatchStudioTaskAction(detail: StudioTaskActionDetail) {
  window.dispatchEvent(
    new CustomEvent<StudioTaskActionDetail>(STUDIO_TASK_ACTION_EVENT, {
      detail,
    })
  )
}

export function getTaskDateGroupKey(tsSec: number, locale?: string): string {
  const date = new Date(tsSec * 1000)
  const now = new Date()
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime()
  const startOfTarget = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime()
  const diffDays = Math.round((startOfToday - startOfTarget) / 86400000)
  if (diffDays === 0) return '__today__'
  if (diffDays === 1) return '__yesterday__'
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function formatTaskTimestamp(tsSec: number, locale?: string): string {
  if (!tsSec) return ''
  return new Intl.DateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(tsSec * 1000))
}
