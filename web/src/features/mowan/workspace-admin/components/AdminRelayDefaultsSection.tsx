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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cpu, Info, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  adminGetRelayDefaults,
  adminUpdateRelayDefaults,
} from '@/features/mowan/workspace/api'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { AdminFormSkeleton, AdminSwitchCard } from './AdminShared'

const RETRY_PRESETS = [0, 1, 2, 3, 4, 5] as const

export function AdminRelayDefaultsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const formIdPrefix = useId()

  const defaultsQuery = useQuery({
    queryKey: ['workspace-admin', 'relay-defaults'],
    queryFn: ({ signal }) => adminGetRelayDefaults(signal),
  })

  const [retries, setRetries] = useState(2)
  const [injectModelIdentity, setInjectModelIdentity] = useState(true)

  useEffect(() => {
    if (typeof defaultsQuery.data?.default_failover_retries === 'number') {
      setRetries(defaultsQuery.data.default_failover_retries)
    }
    if (typeof defaultsQuery.data?.inject_model_identity === 'boolean') {
      setInjectModelIdentity(defaultsQuery.data.inject_model_identity)
    }
  }, [defaultsQuery.data])

  const isDirty = Boolean(
    defaultsQuery.data &&
    (retries !== defaultsQuery.data.default_failover_retries ||
      injectModelIdentity !==
        (defaultsQuery.data.inject_model_identity ?? true))
  )

  const resetDraft = () => {
    if (!defaultsQuery.data) return
    setRetries(defaultsQuery.data.default_failover_retries)
    setInjectModelIdentity(defaultsQuery.data.inject_model_identity ?? true)
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      adminUpdateRelayDefaults({
        default_failover_retries: Math.min(5, Math.max(0, Math.round(retries))),
        inject_model_identity: injectModelIdentity,
      }),
    onSuccess: (saved) => {
      setRetries(saved.default_failover_retries)
      if (typeof saved.inject_model_identity === 'boolean') {
        setInjectModelIdentity(saved.inject_model_identity)
      }
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'relay-defaults'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  if (defaultsQuery.isError && !defaultsQuery.data) {
    return (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void defaultsQuery.refetch()}
      />
    )
  }

  if (defaultsQuery.isLoading && !defaultsQuery.data) {
    return <AdminFormSkeleton />
  }

  return (
    <div
      data-testid='admin-relay-defaults-section'
      className='grid max-w-5xl gap-4 lg:grid-cols-12'
    >
      <Card className='lg:col-span-8'>
        <CardHeader className='border-b'>
          <div className='flex items-center gap-2.5'>
            <IconBadge tone='primary' size='md'>
              <Cpu className='size-4' aria-hidden='true' />
            </IconBadge>
            <div>
              <CardTitle>{t('workspace.admin.relayDefaultsTitle')}</CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.relayDefaultsDesc')}
              </CardDescription>
            </div>
          </div>
          {isDirty ? (
            <CardAction>
              <Badge variant='warning' className='text-[11px]'>
                {t('workspace.admin.unsavedBadge')}
              </Badge>
            </CardAction>
          ) : null}
        </CardHeader>

        <CardContent className='space-y-5'>
          <div className='space-y-2.5'>
            <Label htmlFor={`${formIdPrefix}-retries`}>
              {t('workspace.admin.relayDefaultFailoverLabel')}
            </Label>
            <div className='flex flex-wrap items-center gap-3'>
              <Input
                id={`${formIdPrefix}-retries`}
                type='number'
                min={0}
                max={5}
                step={1}
                data-testid='admin-default-failover-retries'
                className='w-24 tabular-nums'
                value={retries}
                onChange={(e) => {
                  const parsed = Number(e.target.value)
                  if (Number.isNaN(parsed)) return
                  setRetries(Math.min(5, Math.max(0, Math.round(parsed))))
                }}
              />
              <div
                role='group'
                aria-label={t('workspace.admin.relayDefaultFailoverLabel')}
                className='bg-muted/60 border-border/60 inline-flex items-center gap-0.5 rounded-lg border p-0.5'
              >
                {RETRY_PRESETS.map((val) => {
                  const active = retries === val
                  return (
                    <button
                      key={val}
                      type='button'
                      aria-pressed={active}
                      onClick={() => setRetries(val)}
                      className={cn(
                        'min-w-8 cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors',
                        active
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {val}
                    </button>
                  )
                })}
              </div>
              <span className='text-muted-foreground text-xs'>0–5</span>
            </div>
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {t('workspace.admin.relayDefaultFailoverHint')}
            </p>
          </div>

          <Separator />

          <AdminSwitchCard
            id='admin-inject-model-identity-switch'
            testId='admin-inject-model-identity'
            checked={injectModelIdentity}
            onCheckedChange={setInjectModelIdentity}
            label={t('workspace.admin.relayInjectModelIdentityLabel')}
            description={t('workspace.admin.relayInjectModelIdentityHint')}
          />
        </CardContent>

        <CardFooter className='justify-between gap-2'>
          <div>
            {isDirty ? (
              <Button
                type='button'
                size='sm'
                variant='ghost'
                onClick={resetDraft}
                className='gap-1.5 text-xs'
              >
                <RotateCcw className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.common.reset')}</span>
              </Button>
            ) : null}
          </div>
          <Button
            type='button'
            size='sm'
            data-testid='admin-save-relay-defaults'
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            {t('workspace.common.save')}
          </Button>
        </CardFooter>
      </Card>

      <Card className='lg:col-span-4'>
        <CardHeader className='border-b'>
          <CardTitle className='text-sm'>
            {t('workspace.admin.relayScopeTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3 text-xs'>
          <div className='border-border/70 bg-muted/25 flex items-start gap-2.5 rounded-xl border p-3'>
            <IconBadge tone='info' size='sm' className='mt-0.5'>
              <RefreshCw className='size-3.5' aria-hidden='true' />
            </IconBadge>
            <div className='space-y-0.5'>
              <p className='text-foreground font-medium'>
                {t('workspace.admin.relayScopeSmartTitle')}
              </p>
              <p className='text-muted-foreground leading-relaxed'>
                {t('workspace.admin.relayScopeSmartDesc')}
              </p>
            </div>
          </div>

          <div className='border-border/70 bg-muted/25 flex items-start gap-2.5 rounded-xl border p-3'>
            <IconBadge tone='success' size='sm' className='mt-0.5'>
              <ShieldCheck className='size-3.5' aria-hidden='true' />
            </IconBadge>
            <div className='space-y-0.5'>
              <p className='text-foreground font-medium'>
                {t('workspace.admin.relayScopeExternalTitle')}
              </p>
              <p className='text-muted-foreground leading-relaxed'>
                {t('workspace.admin.relayScopeExternalDesc')}
              </p>
            </div>
          </div>

          <div className='border-border/70 bg-muted/25 flex items-start gap-2.5 rounded-xl border p-3'>
            <IconBadge tone='neutral' size='sm' className='mt-0.5'>
              <Info className='size-3.5' aria-hidden='true' />
            </IconBadge>
            <div className='space-y-0.5'>
              <p className='text-foreground font-medium'>
                {t('workspace.admin.relayScopeUserOverrideTitle')}
              </p>
              <p className='text-muted-foreground leading-relaxed'>
                {t('workspace.admin.relayScopeUserOverrideDesc')}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
