import type { ReactNode } from 'react'

import { SOURCE_DESKTOP_PAGES } from '../../data/source-desktop-pages'
import { useT } from '../common'
import { DesktopLanding, type DesktopVersionState } from './DesktopLanding'

import '../../source-desktop-original.css'
import '../../source-desktop-adapter.css'

export function SourceDesktopWorkspace(props: {
  agentId: string
  onOpenApiKey?: () => void
  versionState?: DesktopVersionState
}): ReactNode {
  const { t, language } = useT()
  const definition = SOURCE_DESKTOP_PAGES[props.agentId]
  if (!definition) return null
  return (
    <DesktopLanding
      key={props.agentId}
      definition={definition}
      t={t}
      language={language}
      onOpenApiKey={props.onOpenApiKey}
      versionState={props.versionState}
    />
  )
}
