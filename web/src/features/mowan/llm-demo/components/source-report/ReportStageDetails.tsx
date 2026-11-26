import { ArrowRight, Check, Download, FileText } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { downloadText } from '../../lib/format'
import type { AssetRecord } from '../../types'
import { useT } from '../common'
import {
  reportMetadataCsv,
  reportStepState,
  type SourceReportRuntimeProps,
} from './report-runtime'

export function ReportStageDetails(
  props: SourceReportRuntimeProps & {
    index: number
    documents: AssetRecord[]
    onViewDocument: (document: AssetRecord) => void
  }
) {
  const { t, language } = useT()
  const locale = toIntlLocale(language)
  const number = (value: number) => formatNumber(value, locale)
  const active =
    props.run.stage === props.index && props.run.status === 'pending'
  const exportMetadata = () =>
    downloadText(
      reportMetadataCsv(props.documents, t),
      'local-document-metadata.csv',
      'text/csv'
    )
  const confirmation = active ? (
    <div className='report-local-advance'>
      <Button className='qra' data-v-5409061a='' onClick={props.onAdvance}>
        <span className='qra-jiao' aria-hidden='true' data-v-5409061a='' />
        <Check size={16} strokeWidth={1.75} />
        <span data-v-5409061a=''>{t('agents.continue')}</span>
        <ArrowRight className='qra-jian' size={15} data-v-5409061a='' />
      </Button>
      <small>{t('agents.local')}</small>
    </div>
  ) : null

  if (props.index === 0) {
    const scope = { 'data-v-c00442b8': '' }
    return (
      <div className='jx' {...scope}>
        <div className='jx-biao-bao' {...scope}>
          <table className='jx-biao' {...scope}>
            <thead {...scope}>
              <tr {...scope}>
                <th {...scope}>#</th>
                {(
                  [
                    'wenJian',
                    'guiMo',
                    'ziShu',
                    'saoMiao',
                    'kuai',
                    'zhuangTai',
                  ] as const
                ).map((key) => (
                  <th key={key} {...scope}>
                    {t(`agent.baoGaoYanDu.jieXi.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody {...scope}>
              {props.documents.map((document, index) => (
                <tr key={document.id} {...scope}>
                  <td className='ma' {...scope}>
                    D{String(index + 1).padStart(2, '0')}
                  </td>
                  <td className='ming' {...scope}>
                    <span
                      className={`lx lx-${document.name.split('.').pop()?.toLowerCase() ?? ''}`}
                      {...scope}
                    >
                      {document.name.split('.').pop()?.toUpperCase()}
                    </span>
                    <span className='mz' title={document.name} {...scope}>
                      {document.name}
                    </span>
                  </td>
                  <td className='r' {...scope}>
                    {number(document.size)} B
                  </td>
                  <td className='r' {...scope}>
                    —
                  </td>
                  <td className='r shu' {...scope}>
                    —
                  </td>
                  <td className='r' {...scope}>
                    —
                  </td>
                  <td {...scope}>
                    <span className='zt' {...scope}>
                      —
                    </span>
                    <Button
                      {...scope}
                      variant='ghost'
                      onClick={() => props.onViewDocument(document)}
                      aria-label={`${t('agent.baoGaoYanDu.baoGao.kanYuanWen')} ${document.name}`}
                    >
                      <FileText size={13} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className='jx-zong' {...scope}>
          {t('agents.local')}
        </div>
        {confirmation}
      </div>
    )
  }
  if (props.index === 2) {
    const scope = { 'data-v-552ba155': '' }
    return (
      <div className='cq' {...scope}>
        <div className='cq-du' {...scope}>
          <div className='du da' {...scope}>
            <span className='du-k' {...scope}>
              {t('agent.baoGaoYanDu.chouQu.jinDu')}
            </span>
            <b className='du-v' {...scope}>
              —
            </b>
            <div className='du-tiao' {...scope} />
          </div>
          {(['wenBenKuai', 'shuJuDian', 'faXian', 'cunYi'] as const).map(
            (key) => (
              <div className='du' key={key} {...scope}>
                <span className='du-k' {...scope}>
                  {t(`agent.baoGaoYanDu.chouQu.${key}`)}
                </span>
                <b className='du-v' {...scope}>
                  —
                </b>
              </div>
            )
          )}
        </div>
        <p className='cq-shuo' {...scope}>
          {t('agents.local')}
        </p>
        {props.documents.map((document, index) => (
          <section className='wd' key={document.id} {...scope}>
            <header className='wd-tou' {...scope}>
              <span className='wd-ma' {...scope}>
                D{String(index + 1).padStart(2, '0')}
              </span>
              <b {...scope}>{document.name}</b>
              <span className='wd-ji' {...scope}>
                —
              </span>
              <Button
                {...scope}
                variant='ghost'
                onClick={() => props.onViewDocument(document)}
              >
                {t('agent.baoGaoYanDu.chouQu.dianJiKan')}
              </Button>
            </header>
            <div className='ge-zu' {...scope} />
          </section>
        ))}
        {confirmation}
      </div>
    )
  }
  if (props.index === 3) {
    const scope = { 'data-v-edc8708e': '' }
    return (
      <div className='hy' {...scope}>
        <div className='hy-tj' {...scope}>
          {(['zhiBiao', 'caiXin', 'buCha', 'chongTu', 'queKou'] as const).map(
            (key) => (
              <div className='tj' key={key} {...scope}>
                <b {...scope}>—</b>
                <span {...scope}>{t(`agent.baoGaoYanDu.heYan.tj.${key}`)}</span>
              </div>
            )
          )}
        </div>
        <section className='jz-bao' {...scope}>
          <header {...scope}>
            {t('agent.baoGaoYanDu.heYan.juZhenBiaoTi')}
          </header>
          <div className='kong' {...scope}>
            {t('agents.local')}
          </div>
          <footer className='jz-di' {...scope}>
            <Button {...scope} variant='ghost' onClick={exportMetadata}>
              <Download size={14} />
              {t('agent.baoGaoYanDu.heYan.daoChu')}
            </Button>
          </footer>
        </section>
        {confirmation}
      </div>
    )
  }
  const scope = { 'data-v-a5899a7b': '' }
  const complete = reportStepState(props.run, 4) === 'complete'
  return (
    <div className='zx' {...scope}>
      {complete ? (
        <div className='zx-wan' {...scope}>
          <img
            src='/llm-demo/source/report/zt_wancheng.webp'
            alt=''
            aria-hidden='true'
            {...scope}
          />
          <div className='wan-nei' {...scope}>
            <b {...scope}>
              {props.run.reportMeta?.title || props.run.input.split(/\r?\n/)[0]}
            </b>
            <div className='zl' {...scope}>
              <span className='zl-x' {...scope}>
                <i {...scope}>—</i>
                {t('agent.baoGaoYanDu.zhuanXie.yinYongZhengJu')}
              </span>
              <span className='zl-x' {...scope}>
                <i {...scope}>—</i>
                {t('agent.baoGaoYanDu.zhuanXie.suYuanLv')}
              </span>
            </div>
            <p className='wan-shuo' {...scope}>
              {t('agents.local')}
            </p>
            <div className='wan-cao' {...scope}>
              <Button
                {...scope}
                variant='ghost'
                onClick={() =>
                  document
                    .querySelector('#bgyd-baogao')
                    ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                }
              >
                {t('agent.baoGaoYanDu.zhuanXie.yueDu')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className='zx-zhong' {...scope}>
          <div className='zx-gao' aria-hidden='true' {...scope}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((line) => (
              <i key={line} {...scope} />
            ))}
          </div>
          <p className='zx-zi' {...scope}>
            {t('agents.local')}
          </p>
        </div>
      )}
      {confirmation}
    </div>
  )
}
