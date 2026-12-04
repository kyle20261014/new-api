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
import { Ban, ListChecks, PencilLine, RefreshCw, Trash2, X } from 'lucide-react'
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { IconBadge } from '@/components/ui/icon-badge'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { AdminModelListItem } from '@/features/mowan/workspace/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  isWildcardDisabledRule,
  matchDisabledModelPattern,
  matchDisabledModelRule,
  mergeDisabledModelPatterns,
  normalizeDisabledPattern,
  parseDisabledModelInput,
  removeDisabledModelPattern,
} from '../lib/disabled-models'
import { AdminSearchInput, AdminStatusPill } from './AdminShared'

export interface AdminDisabledModelsCardProps {
  patterns: readonly string[]
  models: readonly AdminModelListItem[]
  isLoading: boolean
  isError: boolean
  isSaving: boolean
  onRetry: () => void
  onSavePatterns: (nextPatterns: string[]) => Promise<boolean>
  editDialogOpen: boolean
  onEditDialogOpenChange: (open: boolean) => void
}

export function AdminDisabledModelsCard(props: AdminDisabledModelsCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const formIdPrefix = useId()

  const [pickOpen, setPickOpen] = useState(false)
  const [pickSearch, setPickSearch] = useState('')
  const deferredPickSearch = useDeferredValue(pickSearch.trim().toLowerCase())
  const [selectedExactKeys, setSelectedExactKeys] = useState<Set<string>>(
    () => new Set()
  )

  const [rulesDraft, setRulesDraft] = useState('')
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const prevEditOpenRef = useRef(false)

  useEffect(() => {
    if (props.editDialogOpen && !prevEditOpenRef.current) {
      setRulesDraft(props.patterns.join('\n'))
    }
    prevEditOpenRef.current = props.editDialogOpen
  }, [props.editDialogOpen, props.patterns])

  const ruleMatchCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const pattern of props.patterns) {
      let count = 0
      for (const item of props.models) {
        if (matchDisabledModelPattern(pattern, item.model_name)) {
          count += 1
        }
      }
      counts.set(pattern, count)
    }
    return counts
  }, [props.patterns, props.models])

  const totalMatchedModels = useMemo(() => {
    if (props.patterns.length === 0) return 0
    let count = 0
    for (const item of props.models) {
      if (matchDisabledModelRule(props.patterns, item.model_name)) {
        count += 1
      }
    }
    return count
  }, [props.patterns, props.models])

  const wildcardRules = useMemo(
    () => props.patterns.filter((p) => isWildcardDisabledRule(p)),
    [props.patterns]
  )

  const openPickDialog = () => {
    const exactSet = new Set<string>()
    for (const pattern of props.patterns) {
      if (!isWildcardDisabledRule(pattern)) {
        exactSet.add(normalizeDisabledPattern(pattern).toLowerCase())
      }
    }
    setSelectedExactKeys(exactSet)
    setPickSearch('')
    setPickOpen(true)
  }

  const openEditDialog = () => {
    setRulesDraft(props.patterns.join('\n'))
    props.onEditDialogOpenChange(true)
  }

  const handleEditDialogOpenChange = (open: boolean) => {
    if (open) {
      setRulesDraft(props.patterns.join('\n'))
    }
    props.onEditDialogOpenChange(open)
  }

  const filteredPickModels = useMemo(() => {
    if (!deferredPickSearch) return props.models
    return props.models.filter((item) => {
      const haystack = [
        item.model_name,
        item.meta?.display_name ?? '',
        item.meta?.vendor ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredPickSearch)
    })
  }, [props.models, deferredPickSearch])

  const pickSummary = useMemo(() => {
    let wildcardCount = 0
    for (const item of props.models) {
      const key = item.model_name.toLowerCase()
      if (
        !selectedExactKeys.has(key) &&
        matchDisabledModelRule(wildcardRules, item.model_name)
      ) {
        wildcardCount += 1
      }
    }
    return {
      selected: selectedExactKeys.size,
      wildcard: wildcardCount,
    }
  }, [props.models, selectedExactKeys, wildcardRules])

  const togglePickModel = (modelName: string) => {
    const key = modelName.toLowerCase()
    setSelectedExactKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const handleSavePickedModels = async () => {
    const knownByLower = new Map<string, string>()
    for (const item of props.models) {
      knownByLower.set(item.model_name.toLowerCase(), item.model_name)
    }
    // Keep existing wildcard rules and any exact rules for models not currently in `props.models`
    const preserved = props.patterns.filter((pattern) => {
      if (isWildcardDisabledRule(pattern)) return true
      const key = normalizeDisabledPattern(pattern).toLowerCase()
      return selectedExactKeys.has(key)
    })
    const addedNames: string[] = []
    for (const key of selectedExactKeys) {
      const known = knownByLower.get(key)
      if (known) {
        addedNames.push(known)
      }
    }
    const nextPatterns = mergeDisabledModelPatterns(preserved, addedNames)
    const ok = await props.onSavePatterns(nextPatterns)
    if (ok) {
      setPickOpen(false)
    }
  }

  const parsedDraft = useMemo(
    () => parseDisabledModelInput(rulesDraft),
    [rulesDraft]
  )

  const draftMatchedCount = useMemo(() => {
    if (parsedDraft.valid.length === 0) return 0
    let count = 0
    for (const item of props.models) {
      if (matchDisabledModelRule(parsedDraft.valid, item.model_name)) {
        count += 1
      }
    }
    return count
  }, [parsedDraft.valid, props.models])

  const handleSaveRulesDraft = async () => {
    if (parsedDraft.invalid.length > 0) return
    const ok = await props.onSavePatterns(parsedDraft.valid)
    if (ok) {
      props.onEditDialogOpenChange(false)
    }
  }

  const handleRemoveRule = (pattern: string) => {
    const next = removeDisabledModelPattern(props.patterns, pattern)
    void props.onSavePatterns(next)
  }

  const handleClearAll = async () => {
    const ok = await props.onSavePatterns([])
    if (ok) {
      setClearConfirmOpen(false)
    }
  }

  let cardBody: ReactNode
  if (props.isError) {
    cardBody = (
      <div className='flex flex-wrap items-center justify-between gap-2 text-xs'>
        <span className='text-destructive'>
          {t('workspace.admin.disabledModelsLoadFailed')}
        </span>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={props.onRetry}
          className='h-7 gap-1.5 text-xs'
        >
          <RefreshCw className='size-3' aria-hidden='true' />
          <span>{t('workspace.admin.refreshBtn')}</span>
        </Button>
      </div>
    )
  } else if (props.patterns.length === 0) {
    cardBody = (
      <p className='text-muted-foreground text-xs'>
        {t('workspace.admin.disabledModelsEmpty')}
      </p>
    )
  } else {
    cardBody = (
      <div
        data-testid='admin-disabled-models-chips'
        className='flex flex-wrap items-center gap-1.5'
      >
        {props.patterns.map((pattern) => {
          const isWildcard = isWildcardDisabledRule(pattern)
          const matchCount = ruleMatchCounts.get(pattern) ?? 0
          return (
            <span
              key={pattern}
              data-testid={`disabled-model-rule-${pattern}`}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs',
                isWildcard
                  ? 'border-warning/35 bg-warning/10 text-foreground'
                  : 'border-destructive/25 bg-destructive/8 text-foreground'
              )}
            >
              <code className='font-mono text-[11px]'>{pattern}</code>
              {isWildcard ? (
                <Badge
                  variant='outline'
                  className='h-4 px-1 text-[10px] font-normal'
                >
                  {t('workspace.admin.disabledModelsWildcardTag')}
                </Badge>
              ) : null}
              <span className='text-muted-foreground text-[10px] tabular-nums'>
                {t('workspace.admin.disabledModelsRuleMatchBadge', {
                  count: matchCount,
                })}
              </span>
              <button
                type='button'
                disabled={props.isSaving}
                onClick={() => handleRemoveRule(pattern)}
                aria-label={t('workspace.admin.disabledModelsRemoveRuleAria', {
                  pattern,
                })}
                className='text-muted-foreground hover:text-destructive focus-visible:ring-ring/50 inline-flex size-4 cursor-pointer items-center justify-center rounded-sm transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50'
              >
                <X className='size-3' aria-hidden='true' />
              </button>
            </span>
          )
        })}
      </div>
    )
  }

  return (
    <>
      <Card
        size='sm'
        data-testid='admin-disabled-models-card'
        className={cn(
          'transition-colors',
          props.patterns.length > 0 &&
            'ring-destructive/25 bg-destructive/[0.02] dark:bg-destructive/[0.05]'
        )}
      >
        <CardHeader className='border-b pb-3'>
          <div className='flex min-w-0 items-start gap-2.5'>
            <IconBadge
              tone={props.patterns.length > 0 ? 'destructive' : 'neutral'}
              size='md'
              className='mt-0.5'
            >
              <Ban className='size-4' aria-hidden='true' />
            </IconBadge>
            <div className='min-w-0 space-y-1'>
              <div className='flex flex-wrap items-center gap-2'>
                <CardTitle className='text-sm'>
                  {t('workspace.admin.disabledModelsTitle')}
                </CardTitle>
                <Badge
                  variant={
                    props.patterns.length > 0 ? 'destructive' : 'outline'
                  }
                  className='text-[11px] tabular-nums'
                >
                  {t('workspace.admin.disabledModelsRuleCount', {
                    count: props.patterns.length,
                  })}
                </Badge>
                {totalMatchedModels > 0 ? (
                  <Badge
                    variant='secondary'
                    className='text-[11px] tabular-nums'
                  >
                    {t('workspace.admin.disabledModelsMatchedCount', {
                      count: totalMatchedModels,
                    })}
                  </Badge>
                ) : null}
              </div>
              <CardDescription className='text-xs leading-relaxed'>
                {t('workspace.admin.disabledModelsDesc')}
              </CardDescription>
            </div>
          </div>
          <CardAction>
            <div className='flex flex-wrap items-center justify-end gap-1.5'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={props.isLoading || props.isSaving || props.isError}
                onClick={openPickDialog}
                data-testid='admin-disabled-models-pick-btn'
                className='h-7 gap-1.5 text-xs'
              >
                <ListChecks className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.admin.disabledModelsPickBtn')}</span>
              </Button>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={props.isLoading || props.isSaving || props.isError}
                onClick={openEditDialog}
                data-testid='admin-disabled-models-edit-btn'
                className='h-7 gap-1.5 text-xs'
              >
                <PencilLine className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.admin.disabledModelsEditRulesBtn')}</span>
              </Button>
              {props.patterns.length > 0 ? (
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  disabled={props.isSaving}
                  onClick={() => setClearConfirmOpen(true)}
                  data-testid='admin-disabled-models-clear-btn'
                  className='text-muted-foreground hover:text-destructive h-7 gap-1 px-2 text-xs'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.admin.disabledModelsClearBtn')}</span>
                </Button>
              ) : null}
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className='pt-3'>{cardBody}</CardContent>
      </Card>

      {/* Dialog 1: Search & multi-select existing models */}
      <Dialog
        open={pickOpen}
        onOpenChange={setPickOpen}
        title={t('workspace.admin.disabledModelsPickDialogTitle')}
        description={t('workspace.admin.disabledModelsPickDialogDesc')}
        contentClassName='sm:max-w-2xl max-h-[84vh]'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setPickOpen(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={props.isSaving}
              data-testid='admin-disabled-models-pick-save'
              onClick={() => void handleSavePickedModels()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-3'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <AdminSearchInput
              value={pickSearch}
              onChange={setPickSearch}
              placeholder={t(
                'workspace.admin.disabledModelsPickSearchPlaceholder'
              )}
              inputTestId='admin-disabled-models-pick-search'
              className='sm:w-72'
            />
            <span className='text-muted-foreground text-xs tabular-nums'>
              {t('workspace.admin.disabledModelsPickSelectedSummary', {
                selected: formatNumber(pickSummary.selected, locale),
                wildcard: formatNumber(pickSummary.wildcard, locale),
              })}
            </span>
          </div>

          <div className='border-border/70 max-h-[46vh] divide-y overflow-y-auto rounded-lg border'>
            {filteredPickModels.length === 0 ? (
              <p className='text-muted-foreground py-8 text-center text-xs'>
                {t('workspace.admin.noMatchingResults')}
              </p>
            ) : (
              filteredPickModels.map((item) => {
                const key = item.model_name.toLowerCase()
                const isChecked = selectedExactKeys.has(key)
                const wildcardHit = matchDisabledModelRule(
                  wildcardRules,
                  item.model_name
                )
                const displayName = item.meta?.display_name || item.model_name

                return (
                  <label
                    key={item.model_name}
                    className={cn(
                      'hover:bg-muted/40 flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-xs transition-colors',
                      (isChecked || wildcardHit) && 'bg-destructive/[0.03]'
                    )}
                  >
                    <div className='flex min-w-0 items-center gap-2.5'>
                      <Checkbox
                        checked={isChecked}
                        onCheckedChange={() => togglePickModel(item.model_name)}
                        aria-label={item.model_name}
                      />
                      <div className='min-w-0'>
                        <p className='text-foreground truncate font-medium'>
                          {displayName}
                        </p>
                        <code className='text-muted-foreground block truncate font-mono text-[11px]'>
                          {item.model_name}
                        </code>
                      </div>
                    </div>
                    <div className='flex shrink-0 items-center gap-1.5'>
                      {item.meta?.vendor ? (
                        <Badge variant='outline' className='text-[10px]'>
                          {item.meta.vendor}
                        </Badge>
                      ) : null}
                      {wildcardHit ? (
                        <AdminStatusPill
                          tone='warning'
                          label={t(
                            'workspace.admin.disabledModelsMatchedByRule',
                            {
                              pattern: wildcardHit,
                            }
                          )}
                        />
                      ) : null}
                    </div>
                  </label>
                )
              })
            )}
          </div>
        </div>
      </Dialog>

      {/* Dialog 2: Batch edit exact model names & wildcard rules */}
      <Dialog
        open={props.editDialogOpen}
        onOpenChange={handleEditDialogOpenChange}
        title={t('workspace.admin.disabledModelsEditDialogTitle')}
        description={t('workspace.admin.disabledModelsEditDialogDesc')}
        contentClassName='sm:max-w-xl'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => props.onEditDialogOpenChange(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={props.isSaving || parsedDraft.invalid.length > 0}
              data-testid='admin-disabled-models-edit-save'
              onClick={() => void handleSaveRulesDraft()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-3'>
          <div className='space-y-1.5'>
            <Label htmlFor={`${formIdPrefix}-rules-textarea`}>
              {t('workspace.admin.disabledModelsEditLabel')}
            </Label>
            <Textarea
              id={`${formIdPrefix}-rules-textarea`}
              data-testid='admin-disabled-models-textarea'
              value={rulesDraft}
              onChange={(e) => setRulesDraft(e.target.value)}
              placeholder={'text-embedding-*\n*-rerank\ngpt-3.5-turbo'}
              aria-invalid={parsedDraft.invalid.length > 0 || undefined}
              className='min-h-[180px] font-mono text-xs'
            />
          </div>

          {parsedDraft.invalid.length > 0 ? (
            <p role='alert' className='text-destructive text-xs'>
              {t('workspace.admin.disabledModelsInvalidPatternError', {
                patterns: parsedDraft.invalid.slice(0, 3).join(', '),
              })}
            </p>
          ) : (
            <p className='text-muted-foreground text-xs tabular-nums'>
              {t('workspace.admin.disabledModelsEditPreview', {
                rules: formatNumber(parsedDraft.valid.length, locale),
                matched: formatNumber(draftMatchedCount, locale),
                total: formatNumber(props.models.length, locale),
              })}
            </p>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title={t('workspace.admin.disabledModelsClearConfirmTitle')}
        desc={t('workspace.admin.disabledModelsClearConfirmDesc', {
          count: props.patterns.length,
        })}
        confirmText={t('workspace.admin.disabledModelsClearBtn')}
        destructive
        isLoading={props.isSaving}
        handleConfirm={() => void handleClearAll()}
      />
    </>
  )
}
