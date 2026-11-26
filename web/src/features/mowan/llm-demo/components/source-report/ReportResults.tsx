import { Download, FileText, List, Printer, Send } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Markdown } from '@/components/ui/markdown'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { loadAssetBlob } from '../../lib/asset-store'
import { downloadText, newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import type { AssetRecord } from '../../types'
import { useT } from '../common'
import { Dialog } from '../dialog'
import {
  localReportMarkdown,
  reportFollowups,
  reportMetadataCsv,
  type SourceReportRuntimeProps,
} from './report-runtime'

const yd = { 'data-v-5ec9de5f': '' }
const zw = { 'data-v-e6f0e671': '' }

export function ReportDocument(props: {
  document: AssetRecord | null
  runId: string
  onClose: () => void
}) {
  const { t } = useT()
  const epoch = useDemoStore((state) => state.epoch)
  const [content, setContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let current = true
    setContent(null)
    setLoading(false)
    const document = props.document
    if (!document) return
    if (!/\.(txt|md|csv)$/i.test(document.name)) return
    setLoading(true)
    const isCurrent = () =>
      current &&
      useDemoStore.getState().epoch === epoch &&
      useDemoStore
        .getState()
        .assets.find((asset) => asset.id === document.id) === document
    const read = async () => {
      try {
        const blob = document.blob ?? (await loadAssetBlob(document.id))
        const text =
          document.text ?? (blob ? await blob.slice(0, 80_000).text() : null)
        if (isCurrent()) setContent(text?.slice(0, 20_000) ?? null)
      } catch {
        if (isCurrent()) setContent(null)
      } finally {
        if (isCurrent()) setLoading(false)
      }
    }
    void read()
    return () => {
      current = false
    }
  }, [props.document, props.runId, epoch])

  return (
    <Dialog
      open={Boolean(props.document)}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('agent.baoGaoYanDu.yuanWen.biaoTi')}
      description={props.document?.name}
      contentClassName='source-report-modal source-report-document sm:max-w-4xl'
      bodyClassName='report-document-body'
    >
      {loading ? (
        <p role='status'>{t('agent.baoGaoYanDu.zhuangTai.yunXing')}</p>
      ) : null}
      {!loading && content !== null ? (
        <pre className='report-document-text'>{content}</pre>
      ) : null}
      {!loading && content === null ? (
        <p role='status'>{t('agents.local')}</p>
      ) : null}
    </Dialog>
  )
}

export function ReportResults(
  props: SourceReportRuntimeProps & {
    documents: AssetRecord[]
    onViewDocument: (document: AssetRecord) => void
  }
) {
  const { t, language } = useT()
  const [toc, setToc] = useState(() => window.innerWidth >= 1280)
  const [question, setQuestion] = useState('')
  const followups = reportFollowups(props.run)
  const markdown = localReportMarkdown(props.run, props.documents, t)
  const documentsCount = formatNumber(
    props.documents.length,
    toIntlLocale(language)
  )
  const send = (input = question) => {
    const value = input.trim()
    if (!value || !props.onSettingsChange || props.run.status !== 'complete') {
      return
    }
    const next = [
      ...followups,
      {
        id: newId('report-followup'),
        question: value.slice(0, 2000),
        answer: `${t('agents.local')}\n\n${props.run.input}`,
      },
    ].slice(-20)
    props.onSettingsChange({
      form: {
        ...props.run.settings?.form,
        reportFollowups: JSON.stringify(next),
      },
    })
    setQuestion('')
  }
  const downloadWorkbook = () =>
    downloadText(
      reportMetadataCsv(props.documents, t),
      'local-document-metadata.csv',
      'text/csv'
    )

  return (
    <>
      <div className='ydq source-report-results' {...yd}>
        <div className='ydq-gj' {...yd}>
          <span className='gj-ma' {...yd}>
            <span className='gj-ma-qian' {...yd}>
              REPORT ·{' '}
            </span>
            {props.run.id}
          </span>
          <span className='gj-xian' {...yd} />
          <Button
            {...yd}
            variant='ghost'
            className={`gj ${toc ? 'on' : ''}`}
            aria-pressed={toc}
            onClick={() => setToc(!toc)}
          >
            <List size={14} />
            {t('agent.baoGaoYanDu.baoGao.muLu')}
          </Button>
          <CopyButton
            className='gj'
            value={markdown}
            size='sm'
            aria-label={t('agent.baoGaoYanDu.baoGao.fuZhi')}
          >
            {t('agent.baoGaoYanDu.baoGao.fuZhi')}
          </CopyButton>
          <Button
            {...yd}
            variant='ghost'
            className='gj'
            onClick={() =>
              downloadText(markdown, 'local-report.md', 'text/markdown')
            }
          >
            <Download size={14} />
            Markdown
          </Button>
          <Button
            {...yd}
            variant='ghost'
            className='gj'
            onClick={() => window.print()}
          >
            <Printer size={14} />
            {t('agent.baoGaoYanDu.baoGao.daYin')}
          </Button>
          <Button
            {...yd}
            variant='ghost'
            className='gj'
            onClick={downloadWorkbook}
          >
            <FileText size={14} />
            {t('agent.baoGaoYanDu.baoGao.diGao')}
          </Button>
        </div>
        <div className='ydq-ti' {...yd}>
          {toc ? (
            <nav
              className='ml'
              aria-label={t('agent.baoGaoYanDu.baoGao.muLu')}
              {...yd}
            >
              <span className='ml-biao' {...yd}>
                {t('agent.baoGaoYanDu.baoGao.muLu')}
              </span>
              <a className='j2' href='#bg-report-text' {...yd}>
                {t('agent.baoGaoYanDu.zhuanXie.yueDu')}
              </a>
              <a className='j2' href='#bg-zhu' {...yd}>
                {t('agent.baoGaoYanDu.baoGao.zhuShi')}
              </a>
              <a className='j2' href='#bg-fulu' {...yd}>
                {t('agent.baoGaoYanDu.baoGao.fangFa')}
              </a>
            </nav>
          ) : null}
          <article className='zhi' {...yd}>
            <header className='zhi-tou' {...yd}>
              <div className='zt-shang' {...yd}>
                <span {...yd}>{props.run.settings?.template}</span>
              </div>
              <h1 {...yd}>
                {props.run.reportMeta?.title ||
                  props.run.input.split(/\r?\n/)[0] ||
                  t('agent.baoGaoYanDu.zhuanXie.yueDu')}
              </h1>
              <div className='zt-yuan' {...yd}>
                <span {...yd}>
                  {t('agent.baoGaoYanDu.baoGao.yuan.wenDang', {
                    n: documentsCount,
                  })}
                </span>
                <span {...yd}>{t('agents.local')}</span>
              </div>
            </header>
            <div id='bg-report-text' className='zhengwen' {...yd}>
              <Markdown>{markdown.replace(/^#[^\n]*\n\n/, '')}</Markdown>
            </div>
            <section id='bg-zhu' className='zhu' {...yd}>
              <h2 {...yd}>{t('agent.baoGaoYanDu.baoGao.zhuShi')}</h2>
              <ol {...yd}>
                {props.documents.map((document, index) => (
                  <li key={document.id} {...yd}>
                    <span className='zhu-hao' {...yd}>
                      D{String(index + 1).padStart(2, '0')}
                    </span>
                    <span className='zhu-chu' {...yd}>
                      {document.name}
                    </span>
                    <Button
                      {...yd}
                      variant='ghost'
                      className='zhu-kan'
                      onClick={() => props.onViewDocument(document)}
                    >
                      {t('agent.baoGaoYanDu.baoGao.kanYuanWen')}
                    </Button>
                  </li>
                ))}
              </ol>
            </section>
            <section id='bg-fulu' className='fulu' {...yd}>
              <h2 {...yd}>{t('agent.baoGaoYanDu.baoGao.fangFa')}</h2>
              <p {...yd}>{t('agents.local')}</p>
              <div className='bg-biao-bao' {...yd}>
                <table {...yd}>
                  <thead {...yd}>
                    <tr {...yd}>
                      <th {...yd}>#</th>
                      <th {...yd}>{t('agent.baoGaoYanDu.jieXi.wenJian')}</th>
                      <th {...yd}>{t('agent.baoGaoYanDu.baoGao.fl.ye')}</th>
                      <th {...yd}>{t('agent.baoGaoYanDu.baoGao.fl.yiDu')}</th>
                    </tr>
                  </thead>
                  <tbody {...yd}>
                    {props.documents.map((document, index) => (
                      <tr key={document.id} {...yd}>
                        <td {...yd}>D{String(index + 1).padStart(2, '0')}</td>
                        <td {...yd}>{document.name}</td>
                        <td {...yd}>—</td>
                        <td {...yd}>—</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </article>
        </div>
      </div>
      <section className='zwq' {...zw}>
        <header className='zwq-tou' {...zw}>
          <h3 {...zw}>{t('agent.baoGaoYanDu.zhuiWen.biaoTi')}</h3>
          <p {...zw}>{t('agents.local')}</p>
        </header>
        {followups.length ? (
          <div className='zwq-lie' {...zw}>
            {followups.map((item) => (
              <div className='wen' key={item.id} {...zw}>
                <div className='wen-hao' {...zw}>
                  {item.question}
                </div>
                <div className='da-hao' {...zw}>
                  {item.answer}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className='zwq-tui' {...zw}>
            <span className='tui-biao' {...zw}>
              {t('agent.baoGaoYanDu.zhuiWen.tuiJian')}
            </span>
            {(['tui1', 'tui2'] as const).map((key) => (
              <Button
                {...zw}
                key={key}
                variant='ghost'
                disabled={!props.onSettingsChange}
                onClick={() =>
                  setQuestion(t(`agent.baoGaoYanDu.zhuiWen.${key}`))
                }
              >
                {t(`agent.baoGaoYanDu.zhuiWen.${key}`)}
              </Button>
            ))}
          </div>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault()
            send()
          }}
          {...zw}
        >
          <Textarea
            {...zw}
            aria-label={t('agent.baoGaoYanDu.zhuiWen.biaoTi')}
            placeholder={t('agent.baoGaoYanDu.zhuiWen.zhanWei')}
            maxLength={2000}
            value={question}
            disabled={!props.onSettingsChange}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault()
                send()
              }
            }}
          />
          <Button
            {...zw}
            type='submit'
            disabled={!question.trim() || !props.onSettingsChange}
          >
            <Send size={14} />
            {t('agent.baoGaoYanDu.zhuiWen.faSong')}
          </Button>
        </form>
      </section>
    </>
  )
}
