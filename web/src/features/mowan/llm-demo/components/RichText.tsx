/* oxlint-disable react/no-array-index-key -- markdown lines are positional and rendered once */
import { useState, type ReactNode } from 'react'

import { useT } from './common'

function CodeBlock({ code, language }: { code: string; language: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard
      ?.writeText(code)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      })
      .catch(() => setCopied(false))
  }
  return (
    <div className='rich-code'>
      <div className='rich-code-head'>
        <span>{language || 'text'}</span>
        <button type='button' className='mini-button' onClick={copy}>
          {copied ? t('common.copied') : t('common.copy')}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0
  let match: RegExpExecArray | null
  let index = 0
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    const token = match[0]
    if (token.startsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${index}`}>{token.slice(2, -2)}</strong>
      )
    } else {
      nodes.push(
        <code key={`${keyPrefix}-c-${index}`}>{token.slice(1, -1)}</code>
      )
    }
    last = match.index + token.length
    index += 1
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

export function RichText({ text }: { text: string }) {
  const segments = text.split(/(```[\s\S]*?```)/g)
  return (
    <div className='rich-text'>
      {segments.map((segment, segmentIndex) => {
        if (segment.startsWith('```')) {
          const body = segment.slice(3, -3).replace(/^\n/, '')
          const newline = body.indexOf('\n')
          const language = newline >= 0 ? body.slice(0, newline).trim() : ''
          const code = newline >= 0 ? body.slice(newline + 1) : body
          return (
            <CodeBlock
              key={`code-${segmentIndex}`}
              code={code.replace(/\n$/, '')}
              language={language}
            />
          )
        }
        const blocks = segment.split(/\n{2,}/)
        return blocks.map((block, blockIndex) => {
          const blockKey = `${segmentIndex}-${blockIndex}`
          const lines = block.split('\n')
          if (lines.every((line) => /^\s*[-•]\s+/.test(line))) {
            return (
              <ul key={`ul-${blockKey}`}>
                {lines.map((line, lineIndex) => (
                  <li key={`li-${blockKey}-${lineIndex}`}>
                    {inline(
                      line.replace(/^\s*[-•]\s+/, ''),
                      `li-${blockKey}-${lineIndex}`
                    )}
                  </li>
                ))}
              </ul>
            )
          }
          if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line))) {
            return (
              <ol key={`ol-${blockKey}`}>
                {lines.map((line, lineIndex) => (
                  <li key={`oli-${blockKey}-${lineIndex}`}>
                    {inline(
                      line.replace(/^\s*\d+[.)]\s+/, ''),
                      `oli-${blockKey}-${lineIndex}`
                    )}
                  </li>
                ))}
              </ol>
            )
          }
          if (lines.length === 1 && /^###\s+/.test(lines[0])) {
            return (
              <h3 key={`h-${blockKey}`}>{lines[0].replace(/^###\s+/, '')}</h3>
            )
          }
          return (
            <p key={`p-${blockKey}`}>
              {lines.map((line, lineIndex) => (
                <span key={`s-${blockKey}-${lineIndex}`}>
                  {inline(line, `s-${blockKey}-${lineIndex}`)}
                  {lineIndex < lines.length - 1 ? <br /> : null}
                </span>
              ))}
            </p>
          )
        })
      })}
    </div>
  )
}
