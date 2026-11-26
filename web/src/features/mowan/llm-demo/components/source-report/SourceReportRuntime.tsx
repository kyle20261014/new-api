import {
  ChevronDown,
  Menu,
  RotateCcw,
  Settings2,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'

import { useDemoStore } from '../../store'
import { useT } from '../common'
import {
  REPORT_STAGES,
  reportDocuments,
  reportStepState,
  type SourceReportRuntimeProps,
} from './report-runtime'
import { ReportPlanning } from './ReportPlanning'
import { ReportDocument, ReportResults } from './ReportResults'
import { ReportStageDetails } from './ReportStageDetails'

import '../../source-report-runtime-original.css'
import '../../source-report-runtime-adapter.css'

const gzt = { 'data-v-69dc1265': '' }
const card = { 'data-v-6506dee8': '' }
const failure = { 'data-v-46433eb3': '' }
const statusKey = {
  complete: 'wanCheng',
  review: 'daiQueRen',
  error: 'shiBai',
  queued: 'daiZhiXing',
} as const
const navState = {
  complete: 'wan',
  review: 'que',
  error: 'shi',
  queued: 'dai',
} as const

export function SourceReportRuntime(props: SourceReportRuntimeProps) {
  const { t } = useT()
  const assets = useDemoStore((state) => state.assets)
  const documents = reportDocuments(props.run, assets)
  const [collapsed, setCollapsed] = useState<number[]>([])
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(
    null
  )
  const selectedDocument =
    documents.find((document) => document.id === selectedDocumentId) ?? null
  useEffect(() => {
    setCollapsed(props.run.status === 'complete' ? [0, 1, 2, 3] : [])
    setSelectedDocumentId(null)
  }, [props.run.id, props.run.status])
  const count = Number.isFinite(props.run.stage)
    ? Math.min(5, Math.max(1, Math.trunc(props.run.stage) + 1))
    : 1
  const visible =
    props.run.status === 'complete'
      ? REPORT_STAGES
      : REPORT_STAGES.slice(0, count)
  const scrollTo = (index: number) =>
    document
      .querySelector(`#bgyd-jd-${index + 1}`)
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' })

  return (
    <div className='gzt source-report-runtime' {...gzt}>
      <header className='gzt-tou' {...gzt}>
        {props.onOpenMenu ? (
          <Button
            {...gzt}
            variant='ghost'
            className='tou-cai'
            aria-label={t('agent.baoGaoYanDu.ceLan.daKai')}
            onClick={props.onOpenMenu}
          >
            <Menu size={18} strokeWidth={1.5} />
          </Button>
        ) : null}
        <div className='tou-ti' {...gzt}>
          <div {...gzt}>
            <span {...gzt}>PROJECT · {props.run.id}</span>
            {props.run.settings?.template ? (
              <span {...gzt}> · {props.run.settings.template}</span>
            ) : null}
          </div>
          <h2 title={props.run.reportMeta?.title || props.run.input} {...gzt}>
            {props.run.reportMeta?.title ||
              props.run.input.split(/\r?\n/)[0] ||
              t('agents.local')}
          </h2>
          <div className='tou-wd' {...gzt}>
            {documents.map((document, index) => (
              <span
                className={`wd-chip lx-${document.name.split('.').pop()?.toLowerCase() ?? ''}`}
                key={document.id}
                title={document.name}
                {...gzt}
              >
                <i {...gzt}>D{String(index + 1).padStart(2, '0')}</i>
                {document.name}
              </span>
            ))}
          </div>
        </div>
        <div className='tou-cao' {...gzt}>
          {props.onRollback && props.run.stage > 1 ? (
            <Button
              {...gzt}
              variant='ghost'
              className='tc'
              onClick={() => props.onRollback?.(1)}
            >
              <RotateCcw size={15} />
              {t('agent.baoGaoYanDu.gongZuoTai.tiaoZhengGuiHua')}
            </Button>
          ) : null}
          <Button
            {...gzt}
            variant='ghost'
            className='tc'
            onClick={props.onConfigure}
          >
            <Settings2 size={15} />
            {t('agent.baoGaoYanDu.qiShi.moXingPeiZhi')}
          </Button>
        </div>
      </header>
      <section className='gzt-jing' {...gzt}>
        {props.scene ?? (
          <div
            className='yjcj report-static-scene'
            data-v-9598fbd5=''
            data-renderer='fallback'
          >
            <img
              className='yjcj-jiangji'
              src='/llm-demo/source/report/hero_bg.webp'
              alt=''
              aria-hidden='true'
              data-v-9598fbd5=''
            />
            <span className='report-scene-stage'>
              {t(
                `agent.baoGaoYanDu.jieDian.${REPORT_STAGES[Math.min(4, Math.max(0, props.run.stage))]?.key ?? 'jieXi'}.biaoTi`
              )}
            </span>
            <small>{t('agents.local')}</small>
          </div>
        )}
      </section>
      <ol className='gzt-gui' {...gzt}>
        {REPORT_STAGES.map((stage, index) => (
          <li
            className={`g-${navState[reportStepState(props.run, index)]}`}
            key={stage.code}
            {...gzt}
          >
            <Button
              {...gzt}
              variant='ghost'
              className='report-nav-step'
              onClick={() => scrollTo(index)}
              disabled={index >= visible.length}
              aria-current={props.run.stage === index ? 'step' : undefined}
            >
              <span className='gui-hao' {...gzt}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className='gui-wen' {...gzt}>
                <b {...gzt}>
                  {t(`agent.baoGaoYanDu.jieDian.${stage.key}.biaoTi`)}
                </b>
                <small {...gzt}>{stage.code}</small>
              </span>
            </Button>
            {index < 4 ? <i className='gui-xian' {...gzt} /> : null}
          </li>
        ))}
      </ol>
      <div className='gzt-jd' {...gzt}>
        {visible.map((stage, index) => {
          const state = reportStepState(props.run, index)
          const folded = collapsed.includes(index)
          return (
            <section
              id={`bgyd-jd-${index + 1}`}
              className={`jdk zt-${statusKey[state]} ${folded ? 'is-zhedie' : ''}`}
              key={stage.code}
              {...card}
            >
              <header className='jdk-tou' {...card}>
                <span className='jdk-hao' {...card}>
                  <i {...card}>{String(index + 1).padStart(2, '0')}</i>
                  <small {...card}>{stage.code}</small>
                </span>
                <span className='jdk-ti' {...card}>
                  <b {...card}>
                    {t(`agent.baoGaoYanDu.jieDian.${stage.key}.biaoTi`)}
                  </b>
                </span>
                <span className='jdk-zt' {...card}>
                  <i className='zt-deng' {...card} />
                  {t(`agent.baoGaoYanDu.zhuangTai.${statusKey[state]}`)}
                </span>
                {props.run.status === 'complete' && index < 4 ? (
                  <Button
                    {...card}
                    variant='ghost'
                    className='jdk-zhe'
                    aria-label={t(
                      `agent.baoGaoYanDu.jieDian.${stage.key}.biaoTi`
                    )}
                    aria-expanded={!folded}
                    aria-controls={`bgyd-body-${index}`}
                    onClick={() =>
                      setCollapsed((current) =>
                        current.includes(index)
                          ? current.filter((value) => value !== index)
                          : [...current, index]
                      )
                    }
                  >
                    <ChevronDown size={16} />
                  </Button>
                ) : null}
              </header>
              <div
                className='jdk-ti-nei'
                id={`bgyd-body-${index}`}
                hidden={folded}
                {...card}
              >
                {state === 'error' ? (
                  <div className='cwk' role='alert' {...failure}>
                    <TriangleAlert size={18} />
                    <div className='cwk-nei' {...failure}>
                      {t('agents.error')}
                    </div>
                    <Button
                      {...failure}
                      className='cwk-an'
                      variant='ghost'
                      onClick={props.onRetry}
                    >
                      {t('agent.baoGaoYanDu.cuoWu.chongShi')}
                    </Button>
                  </div>
                ) : null}
                {state !== 'error' && index === 1 ? (
                  <ReportPlanning
                    key={props.run.id}
                    {...props}
                    readOnly={state !== 'review'}
                  />
                ) : null}
                {state !== 'error' && index !== 1 ? (
                  <ReportStageDetails
                    {...props}
                    index={index}
                    documents={documents}
                    onViewDocument={(document) =>
                      setSelectedDocumentId(document.id)
                    }
                  />
                ) : null}
              </div>
            </section>
          )
        })}
      </div>
      {props.run.status === 'complete' ? (
        <section id='bgyd-baogao' className='gzt-bg' {...gzt}>
          <ReportResults
            key={props.run.id}
            {...props}
            documents={documents}
            onViewDocument={(document) => setSelectedDocumentId(document.id)}
          />
        </section>
      ) : null}
      <ReportDocument
        document={selectedDocument}
        runId={props.run.id}
        onClose={() => setSelectedDocumentId(null)}
      />
    </div>
  )
}
