import { Download, ExternalLink, RotateCcw, Square } from 'lucide-react'
import { useEffect, useState } from 'react'

import { WEB_SAMPLE_HTML } from '../data/samples'
import { useT } from './common'
import { Dialog } from './dialog'

export function WebPreview({ html }: { html?: string }) {
  const { t } = useT()
  const [markup, setMarkup] = useState(html || WEB_SAMPLE_HTML)
  const [runKey, setRunKey] = useState(0)
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [stopped, setStopped] = useState(false)

  useEffect(() => {
    if (html) {
      setMarkup(html)
      return
    }
    let cancelled = false
    void fetch('/llm-demo/fixtures/web-sample.html')
      .then((response) =>
        response.ok
          ? response.text()
          : Promise.reject(new Error('fixture missing'))
      )
      .then((text) => {
        if (!cancelled) setMarkup(text)
      })
      .catch(() => {
        if (!cancelled) setMarkup(WEB_SAMPLE_HTML)
      })
    return () => {
      cancelled = true
    }
  }, [html])

  return (
    <div className='web-preview'>
      <div className='web-preview-toolbar'>
        <span className='web-preview-title'>{t('web.title')}</span>
        <span className='web-preview-url'>
          /llm-demo/fixtures/web-sample.html
        </span>
        <button
          type='button'
          className='mini-button'
          onClick={() => {
            setStopped(false)
            setLoaded(false)
            setRunKey((value) => value + 1)
          }}
        >
          <RotateCcw size={11} /> {t('web.run')}
        </button>
        <button
          type='button'
          className='mini-button'
          disabled={stopped}
          onClick={() => {
            setStopped(true)
            setLoaded(false)
          }}
        >
          <Square size={10} /> {t('web.stop')}
        </button>
        <button
          type='button'
          className='mini-button'
          onClick={() => setOpen(true)}
        >
          <ExternalLink size={11} /> {t('web.fullscreen')}
        </button>
        <a
          className='mini-button'
          href='/llm-demo/fixtures/web-sample.html'
          download='mowan-web-sample.html'
        >
          <Download size={11} /> HTML
        </a>
      </div>
      <div className='web-preview-frame'>
        {stopped ? (
          <div className='web-preview-loading'>{t('web.stop')}</div>
        ) : (
          <>
            <iframe
              key={runKey}
              title={t('web.title')}
              sandbox='allow-scripts'
              srcDoc={markup}
              onLoad={() => setLoaded(true)}
            />
            {!loaded ? (
              <div className='web-preview-loading'>{t('common.loading')}</div>
            ) : null}
          </>
        )}
      </div>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('web.title')}
        description='/llm-demo/fixtures/web-sample.html'
        contentClassName='sm:max-w-6xl'
        footer={
          <div className='stack-row'>
            <a
              className='secondary-button'
              href='/llm-demo/fixtures/web-sample.html'
              download='mowan-web-sample.html'
            >
              <Download size={13} /> {t('artifact.download')}
            </a>
            <button
              type='button'
              className='primary-button'
              onClick={() => setOpen(false)}
            >
              {t('common.close')}
            </button>
          </div>
        }
      >
        {stopped ? (
          <div className='web-preview-loading'>{t('web.stop')}</div>
        ) : (
          <iframe
            title={t('web.title')}
            sandbox='allow-scripts'
            srcDoc={markup}
            className='web-preview-fullscreen'
          />
        )}
      </Dialog>
    </div>
  )
}
