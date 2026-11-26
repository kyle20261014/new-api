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
import { KeyRound, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createApiKey, fetchTokenKey, getApiKeys } from '@/features/keys/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

export interface OpenApiDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeModelName: string
}

export function OpenApiDialog(props: OpenApiDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [newKeyName, setNewKeyName] = useState('')
  const [revealedKeys, setRevealedKeys] = useState<Record<number, string>>({})

  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/v1`
      : 'http://localhost:3000/v1'

  const tokensQuery = useQuery({
    queryKey: ['workspace', 'api-tokens'],
    queryFn: async () => {
      const res = await getApiKeys({ p: 1, size: 20 })
      const body = requireServerSuccess(res)
      return body.data?.items ?? []
    },
    enabled: props.open,
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      const name = newKeyName.trim() || 'Workspace Key'
      const res = await createApiKey({
        name,
        remain_quota: 500000,
        expired_time: -1,
        unlimited_quota: true,
        model_limits_enabled: false,
        model_limits: '',
        allow_ips: '',
        group: '',
      })
      requireServerSuccess(res)
    },
    onSuccess: () => {
      setNewKeyName('')
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'api-tokens'],
      })
      toast.success(t('workspace.openApi.createdToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const revealMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetchTokenKey(id)
      const body = requireServerSuccess(res)
      return { id, key: body.data?.key ?? '' }
    },
    onSuccess: (result) => {
      if (result.key) {
        setRevealedKeys((prev) => ({ ...prev, [result.id]: result.key }))
      }
    },
    onError: (err) => handleServerError(err),
  })

  const sampleModel = props.activeModelName || 'gpt-4o-mini'
  const curlSnippet = `curl ${baseUrl}/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-YOUR_API_KEY" \\
  -d '{
    "model": "${sampleModel}",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`

  const tokens = tokensQuery.data ?? []

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.tiles.openApi')}
      description={t('workspace.openApi.subtitle')}
      contentClassName='sm:max-w-2xl'
    >
      <div className='space-y-4 text-xs'>
        <div className='border-border bg-muted/30 flex items-center justify-between gap-2 rounded-xl border p-3'>
          <div className='min-w-0'>
            <div className='text-foreground font-semibold'>Base URL</div>
            <div className='text-muted-foreground truncate font-mono'>
              {baseUrl}
            </div>
          </div>
          <CopyButton value={baseUrl} variant='outline' size='sm' />
        </div>

        <div className='flex items-center gap-2'>
          <Input
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder={t('workspace.openApi.keyNamePlaceholder')}
            aria-label={t('workspace.openApi.keyNamePlaceholder')}
            className='h-8 text-xs'
          />
          <Button
            type='button'
            size='sm'
            disabled={createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className='h-8 shrink-0 gap-1 text-xs'
          >
            <Plus className='size-3.5' />
            <span>{t('workspace.openApi.createKeyBtn')}</span>
          </Button>
        </div>

        <div className='max-h-44 space-y-1.5 overflow-y-auto'>
          {tokens.length === 0 ? (
            <div className='text-muted-foreground py-4 text-center'>
              {t('workspace.openApi.emptyKeys')}
            </div>
          ) : (
            tokens.map((tok) => {
              const fullKey = revealedKeys[tok.id]
              const displayKey = fullKey ? `sk-${fullKey}` : `sk-${tok.key}`
              return (
                <div
                  key={tok.id}
                  className='border-border bg-card flex items-center justify-between gap-2 rounded-xl border px-3 py-2'
                >
                  <div className='flex min-w-0 items-center gap-2'>
                    <KeyRound
                      className='size-3.5 shrink-0 text-amber-500'
                      aria-hidden='true'
                    />
                    <div className='min-w-0'>
                      <div className='text-foreground truncate font-medium'>
                        {tok.name}
                      </div>
                      <div className='text-muted-foreground truncate font-mono text-[11px]'>
                        {displayKey}
                      </div>
                    </div>
                  </div>
                  <div className='flex shrink-0 items-center gap-1'>
                    {fullKey ? (
                      <CopyButton
                        value={`sk-${fullKey}`}
                        variant='outline'
                        size='sm'
                      />
                    ) : (
                      <Button
                        type='button'
                        size='sm'
                        variant='outline'
                        disabled={revealMutation.isPending}
                        onClick={() => revealMutation.mutate(tok.id)}
                        className='h-7 px-2.5 text-[11px]'
                      >
                        {t('workspace.openApi.revealKeyBtn')}
                      </Button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className='space-y-1.5'>
          <div className='flex items-center justify-between'>
            <span className='text-foreground font-semibold'>
              {t('workspace.openApi.quickstartTitle')}
            </span>
            <CopyButton value={curlSnippet} variant='ghost' size='sm' />
          </div>
          <pre className='border-border overflow-x-auto rounded-xl border bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100'>
            {curlSnippet}
          </pre>
        </div>
      </div>
    </Dialog>
  )
}
