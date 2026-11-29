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
import { ExternalLink, FileSpreadsheet, KeyRound, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { createApiKey, fetchTokenKey, getApiKeys } from '@/features/keys/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { WorkspaceModelCategory } from '../types'
import { PrototypeDialog } from './shared'

export interface OpenApiDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeModelName: string
  activeCategory?: WorkspaceModelCategory
  onNavigateToPath?: (to: '/dashboard' | '/keys' | '/usage-logs') => void
}

type ExampleTab = 'openai' | 'anthropic' | 'multimodal'

const EXAMPLE_TABS: ReadonlyArray<{ id: ExampleTab; labelKey: string }> = [
  { id: 'openai', labelKey: 'workspace.openApi.tabOpenAI' },
  { id: 'anthropic', labelKey: 'workspace.openApi.tabAnthropic' },
  { id: 'multimodal', labelKey: 'workspace.openApi.tabMultimodal' },
]

export function OpenApiDialog(props: OpenApiDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [newKeyName, setNewKeyName] = useState('')
  const [revealedKeys, setRevealedKeys] = useState<Record<number, string>>({})
  const [exampleTab, setExampleTab] = useState<ExampleTab>('openai')

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'http://localhost:3000'
  const baseUrl = `${origin}/v1`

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
  const openAiSnippet = `curl ${baseUrl}/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-YOUR_API_KEY" \\
  -d '{
    "model": "${sampleModel}",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`

  const anthropicSnippet = `curl ${origin}/v1/messages \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: sk-YOUR_API_KEY" \\
  -H "anthropic-version: 2023-06-01" \\
  -d '{
    "model": "${sampleModel}",
    "max_tokens": 1024,
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`

  let multimodalSnippet = `curl ${baseUrl}/images/generations \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-YOUR_API_KEY" \\
  -d '{
    "model": "${sampleModel}",
    "prompt": "A serene neon-lit cyber studio at dusk",
    "size": "1024x1024"
  }'`
  if (props.activeCategory === 'audio') {
    multimodalSnippet = `curl ${baseUrl}/audio/speech \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-YOUR_API_KEY" \\
  -d '{
    "model": "${sampleModel}",
    "input": "Hello from Mowan AI Gateway.",
    "voice": "alloy"
  }' --output speech.mp3`
  } else if (props.activeCategory === 'chat') {
    multimodalSnippet = `curl ${baseUrl}/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-YOUR_API_KEY" \\
  -d '{
    "model": "${sampleModel}",
    "messages": [{
      "role": "user",
      "content": [
        {"type": "text", "text": "Describe this image"},
        {"type": "image_url", "image_url": {"url": "https://example.com/demo.png"}}
      ]
    }]
  }'`
  }

  let activeSnippet = openAiSnippet
  if (exampleTab === 'anthropic') {
    activeSnippet = anthropicSnippet
  } else if (exampleTab === 'multimodal') {
    activeSnippet = multimodalSnippet
  }

  const navigateConsole = (to: '/keys' | '/usage-logs') => {
    props.onOpenChange(false)
    if (props.onNavigateToPath) {
      props.onNavigateToPath(to)
      return
    }
    if (typeof window !== 'undefined') {
      window.location.assign(to)
    }
  }

  const tokens = tokensQuery.data ?? []

  return (
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.tiles.openApi')}
      description={t('workspace.openApi.subtitle')}
      contentClassName='topmenu-modal sm:max-w-2xl'
      closeClassName='topmenu-modal-close'
      footer={
        <div className='flex w-full flex-wrap items-center justify-between gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <button
              type='button'
              className='secondary-button inline-flex items-center gap-1.5'
              onClick={() => navigateConsole('/keys')}
            >
              <KeyRound size={13} aria-hidden='true' />
              <span>{t('workspace.openApi.manageKeysConsoleBtn')}</span>
              <ExternalLink size={12} aria-hidden='true' />
            </button>
            <button
              type='button'
              className='secondary-button inline-flex items-center gap-1.5'
              onClick={() => navigateConsole('/usage-logs')}
            >
              <FileSpreadsheet size={13} aria-hidden='true' />
              <span>{t('workspace.openApi.viewLogsConsoleBtn')}</span>
              <ExternalLink size={12} aria-hidden='true' />
            </button>
          </div>
          <button
            type='button'
            className='primary-button'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.close')}
          </button>
        </div>
      }
    >
      <div className='space-y-4 text-xs'>
        <div className='mowan-workspace-card border-border bg-card flex items-center justify-between gap-2 rounded-xl border p-3'>
          <div className='min-w-0'>
            <div className='text-foreground font-semibold'>
              {t('workspace.openApi.baseUrlLabel')}
            </div>
            <div className='text-muted-foreground truncate font-mono'>
              {baseUrl}
            </div>
          </div>
          <CopyButton value={baseUrl} variant='outline' size='sm' />
        </div>

        <div className='flex items-center gap-2'>
          <input
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder={t('workspace.openApi.keyNamePlaceholder')}
            aria-label={t('workspace.openApi.keyNamePlaceholder')}
            className='form-input flex-1'
          />
          <button
            type='button'
            className='primary-button shrink-0'
            disabled={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            <Plus size={13} aria-hidden='true' />
            <span>{t('workspace.openApi.createKeyBtn')}</span>
          </button>
        </div>

        <div className='max-h-48 space-y-1.5 overflow-y-auto'>
          {tokens.length === 0 ? (
            <div className='empty-block'>
              <div className='empty-title'>
                {t('workspace.openApi.emptyKeys')}
              </div>
            </div>
          ) : (
            tokens.map((tok) => {
              const fullKey = revealedKeys[tok.id]
              const displayKey = fullKey ? `sk-${fullKey}` : `sk-${tok.key}`
              return (
                <div
                  key={tok.id}
                  className='mowan-workspace-card border-border bg-card flex items-center justify-between gap-2 rounded-xl border px-3 py-2'
                >
                  <div className='flex min-w-0 items-center gap-2'>
                    <KeyRound
                      size={14}
                      className='shrink-0 text-amber-500'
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
                      <button
                        type='button'
                        className='mini-button'
                        disabled={revealMutation.isPending}
                        onClick={() => revealMutation.mutate(tok.id)}
                      >
                        {t('workspace.openApi.revealKeyBtn')}
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className='space-y-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <span className='text-foreground font-semibold'>
              {t('workspace.openApi.quickstartTitle')}
            </span>
            <div className='flex items-center gap-2'>
              <div
                className='site-msg-tabs'
                role='tablist'
                aria-label={t('workspace.openApi.quickstartTitle')}
              >
                {EXAMPLE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type='button'
                    role='tab'
                    aria-selected={exampleTab === tab.id}
                    className={`site-msg-tab${exampleTab === tab.id ? ' active' : ''}`}
                    onClick={() => setExampleTab(tab.id)}
                  >
                    {t(tab.labelKey)}
                  </button>
                ))}
              </div>
              <CopyButton value={activeSnippet} variant='ghost' size='sm' />
            </div>
          </div>
          <pre className='border-border bg-muted/60 text-foreground overflow-x-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed'>
            {activeSnippet}
          </pre>
        </div>
      </div>
    </PrototypeDialog>
  )
}
