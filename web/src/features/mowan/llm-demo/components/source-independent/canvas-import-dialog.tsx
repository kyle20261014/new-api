import { Dialog } from '@base-ui/react/dialog'
import { Check, FolderCheck, Image, Upload, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import type { CanvasImportMessageKey } from '../../i18n/source-canvas-import-messages'
import { useT } from '../common'

import '../../source-canvas-import-original.css'
import '../../source-canvas-import-adapter.css'

export type CanvasImportTab = 'template' | 'mine' | 'code'
export interface CanvasImportEntry {
  id: string
  name: string
  updatedAt?: string
}
export interface CanvasImportRequest {
  kind: 'mine' | 'source-template'
  id: string
}
export interface CanvasImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Actual agent/canvas/run/epoch ownership key; changing it discards the selection and code. */
  ownerKey: string
  currentCanvasId?: string
  initialTab?: CanvasImportTab
  disabled?: boolean
  mine?: readonly CanvasImportEntry[]
  /** Verified static metadata only. The cached Source API catalog has no known static entries. */
  sourceTemplates?: readonly CanvasImportEntry[]
  /** Parent validates ownership, resolves known local graphs and remaps fresh node/edge IDs. */
  onImport: (request: CanvasImportRequest) => void
}
const scope = { 'data-v-1cfb9bf1': '' }
const tabs = ['template', 'mine', 'code'] as const
const sourceKeys = {
  title: 'agent.canvas.huaBu.huaBu.importCanvas',
  close: 'agent.canvas.huaBu.huaBu.close',
  template: 'agent.canvas.huaBu.huaBu.importTabTemplate',
  mine: 'agent.canvas.huaBu.huaBu.importTabMine',
  code: 'agent.canvas.huaBu.huaBu.importCode',
  import: 'agent.canvas.huaBu.huaBu.import',
  codeLabel: 'agent.canvas.huaBu.huaBu.enterImportCode',
  codePlaceholder: 'agent.canvas.huaBu.huaBu.enter32CharImportCode',
  codeHint: 'agent.canvas.huaBu.huaBu.importCanvasOrAssetHint',
  emptyTemplate: 'agent.canvas.huaBu.huaBu.noImportTemplates',
  emptyMine: 'agent.canvas.huaBu.huaBu.noOtherCanvases',
  untitled: 'agent.canvas.huaBu.huaBu.untitledCanvas',
} as const satisfies Record<string, CanvasImportMessageKey>

export function CanvasImportDialog(props: CanvasImportDialogProps) {
  return <CanvasImportSession key={props.ownerKey} {...props} />
}

function CanvasImportSession(props: CanvasImportDialogProps) {
  const { t } = useT()
  const label = (key: CanvasImportMessageKey) => t(key)
  const [tab, setTab] = useState<CanvasImportTab>(
    props.initialTab ?? 'template'
  )
  const [selected, setSelected] = useState<CanvasImportRequest | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)
  const panelId = useId()
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const committed = useRef(false)
  const mine = (props.mine ?? []).filter(
    (entry) => entry.id !== props.currentCanvasId
  )
  const sourceTemplates = props.sourceTemplates ?? []
  useEffect(() => {
    committed.current = false
    setTab(props.initialTab ?? 'template')
    setSelected(null)
    setCode('')
    setError(false)
  }, [props.open, props.initialTab])
  const selectTab = (next: CanvasImportTab) => {
    setTab(next)
    setSelected(null)
    setError(false)
  }
  const tabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const positions: Record<string, number> = {
      ArrowRight: (index + 1) % 3,
      ArrowLeft: (index + 2) % 3,
      Home: 0,
      End: 2,
    }
    const next = positions[event.key] ?? -1
    if (next < 0) return
    event.preventDefault()
    selectTab(tabs[next])
    tabRefs.current[next]?.focus()
  }
  const selectionExists =
    selected &&
    (selected.kind === 'mine'
      ? tab === 'mine' && mine.some((entry) => entry.id === selected.id)
      : tab === 'template' &&
        sourceTemplates.some((entry) => entry.id === selected.id))
  const canImport =
    !props.disabled &&
    (tab === 'code' ? code.trim().length === 32 : !!selectionExists)
  const confirm = () => {
    if (!props.open || !canImport || committed.current) return
    if (tab === 'code') {
      setError(true)
      return
    }
    if (!selected || !selectionExists) return
    committed.current = true
    props.onImport(selected)
    props.onOpenChange(false)
  }
  const item = (entry: CanvasImportEntry, kind: 'mine' | 'source-template') => {
    const active = selected?.kind === kind && selected.id === entry.id
    const Icon = kind === 'mine' ? Image : FolderCheck
    return (
      <Button
        key={`${kind}:${entry.id}`}
        type='button'
        className={`dr-item${active ? ' active' : ''}`}
        {...scope}
        aria-pressed={active}
        disabled={props.disabled}
        onClick={() => setSelected(active ? null : { kind, id: entry.id })}
      >
        <span className='dr-item-icon' {...scope}>
          <Icon size={22} aria-hidden='true' {...scope} />
        </span>
        <span className='dr-item-body' {...scope}>
          <span className='dr-item-name' {...scope}>
            {entry.name || label(sourceKeys.untitled)}
          </span>
          {entry.updatedAt && (
            <span className='dr-item-time' {...scope}>
              {entry.updatedAt}
            </span>
          )}
        </span>
        {active && (
          <span className='dr-item-check' {...scope}>
            <Check size={16} aria-hidden='true' {...scope} />
          </span>
        )}
      </Button>
    )
  }
  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop
          className='dr-overlay canvas-import-source'
          {...scope}
        />
        <Dialog.Popup className='dr-box canvas-import-source' {...scope}>
          <div className='dr-header' {...scope}>
            <Dialog.Title className='dr-title' {...scope}>
              {label(sourceKeys.title)}
            </Dialog.Title>
            <Dialog.Close
              render={
                <Button
                  type='button'
                  className='dr-close'
                  aria-label={label(sourceKeys.close)}
                  {...scope}
                >
                  <X size={18} aria-hidden='true' {...scope} />
                </Button>
              }
            />
          </div>
          <Dialog.Description className='sr-only'>
            {label('sourceCanvasImport.boundary')}
          </Dialog.Description>
          <div
            role='tablist'
            aria-label={label(sourceKeys.title)}
            className='dr-tabs'
            {...scope}
          >
            {tabs.map((value, index) => (
              <Button
                key={value}
                ref={(node) => {
                  tabRefs.current[index] = node
                }}
                type='button'
                role='tab'
                id={`${panelId}-${value}`}
                aria-selected={tab === value}
                aria-controls={`${panelId}-panel`}
                tabIndex={tab === value ? 0 : -1}
                className={`dr-tab${tab === value ? ' active' : ''}`}
                {...scope}
                onClick={() => selectTab(value)}
                onKeyDown={(event) => tabKey(event, index)}
              >
                {label(sourceKeys[value])}
              </Button>
            ))}
          </div>
          <div
            role='tabpanel'
            id={`${panelId}-panel`}
            aria-labelledby={`${panelId}-${tab}`}
            className='dr-body'
            {...scope}
          >
            {tab === 'code' && (
              <div className='dr-code-box' {...scope}>
                <label htmlFor={`${panelId}-code-input`} {...scope}>
                  {label(sourceKeys.codeLabel)}
                </label>
                <Input
                  id={`${panelId}-code-input`}
                  value={code}
                  maxLength={32}
                  placeholder={label(sourceKeys.codePlaceholder)}
                  disabled={props.disabled}
                  aria-invalid={error}
                  aria-describedby={`${panelId}-hint${error ? ` ${panelId}-error` : ''}`}
                  {...scope}
                  onChange={(event) => {
                    setCode(event.target.value)
                    setError(false)
                  }}
                />
                <p id={`${panelId}-hint`} {...scope}>
                  {label(sourceKeys.codeHint)}
                </p>
                {error && (
                  <div
                    id={`${panelId}-error`}
                    role='alert'
                    className='dr-error'
                    {...scope}
                  >
                    {label('sourceCanvasImport.codeUnavailable')}
                  </div>
                )}
              </div>
            )}
            {tab === 'mine' &&
              (mine.length ? (
                <div className='dr-list' {...scope}>
                  {mine.map((entry) => item(entry, 'mine'))}
                </div>
              ) : (
                <div className='dr-state' {...scope}>
                  <span {...scope}>{label(sourceKeys.emptyMine)}</span>
                </div>
              ))}
            {tab === 'template' &&
              (sourceTemplates.length ? (
                <div className='dr-list' {...scope}>
                  {sourceTemplates.map((entry) =>
                    item(entry, 'source-template')
                  )}
                </div>
              ) : (
                <div className='dr-state' {...scope}>
                  <span {...scope}>{label(sourceKeys.emptyTemplate)}</span>
                </div>
              ))}
          </div>
          <div className='dr-footer' {...scope}>
            <Dialog.Close
              render={
                <Button
                  type='button'
                  className='dr-btn dr-btn-cancel'
                  {...scope}
                >
                  {t('common.cancel')}
                </Button>
              }
            />
            <Button
              type='button'
              className='dr-btn dr-btn-confirm'
              {...scope}
              disabled={!canImport}
              onClick={confirm}
            >
              <Upload size={16} aria-hidden='true' {...scope} />
              {label(sourceKeys.import)}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
