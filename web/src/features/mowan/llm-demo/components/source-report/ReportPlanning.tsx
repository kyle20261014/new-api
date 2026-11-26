import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { newId } from '../../lib/format'
import { useT } from '../common'
import {
  reportLines,
  reportMetrics,
  reportOutline,
  type ReportMetricRow,
  type ReportOutlineRow,
  type SourceReportRuntimeProps,
} from './report-runtime'

const gh = { 'data-v-0978c329': '' }
const qra = { 'data-v-5409061a': '' }

export function ReportPlanning(
  props: SourceReportRuntimeProps & { readOnly?: boolean }
) {
  const { t } = useT()
  const [questionRows, setQuestionRows] = useState(() =>
    reportLines(props.run.settings?.questions).map((value) => ({
      id: newId('report-question'),
      value,
    }))
  )
  const questions = questionRows.map((row) => row.value)
  const outline = reportOutline(props.run)
  const [metrics, setMetricRows] = useState(() => reportMetrics(props.run))
  useEffect(() => {
    setQuestionRows((current) =>
      current.map((row) => row.value).join('\n') ===
      (props.run.settings?.questions ?? '')
        ? current
        : reportLines(props.run.settings?.questions).map((value) => ({
            id: newId('report-question'),
            value,
          }))
    )
    setMetricRows((current) =>
      current.map((row) => row.name).join('\n') ===
      (props.run.settings?.metrics ?? '')
        ? current
        : reportMetrics(props.run)
    )
  }, [props.run])
  const editable =
    !props.readOnly && props.run.status === 'pending' && props.run.stage === 1
  const settingsEditable = editable && Boolean(props.onSettingsChange)
  const form = props.run.settings?.form ?? {}
  const setQuestions = (next: { id: string; value: string }[]) => {
    if (!editable) return
    setQuestionRows(next)
    props.onPlanningChange({
      questions: next.map((row) => row.value).join('\n'),
    })
  }
  const setOutline = (next: ReportOutlineRow[]) => {
    if (settingsEditable) {
      props.onSettingsChange?.({
        form: { ...form, reportOutline: JSON.stringify(next) },
      })
    }
  }
  const setMetrics = (next: ReportMetricRow[]) => {
    if (!editable) return
    setMetricRows(next)
    props.onPlanningChange({ metrics: next.map((row) => row.name).join('\n') })
    props.onSettingsChange?.({
      form: { ...form, reportMetricDetails: JSON.stringify(next) },
    })
  }
  const canConfirm =
    questions.some((item) => item.trim()) ||
    metrics.some((row) => row.name.trim())
  const withinLimits =
    questions.length <= 8 && outline.length <= 14 && metrics.length <= 40
  const extent = props.run.settings?.extent ?? '标准'
  const language = props.run.settings?.outputLanguage ?? '简体中文'

  if (!editable) {
    return (
      <div className='gh' {...gh}>
        <div className='gh-wan' {...gh}>
          <div className='wan-hang' {...gh}>
            <span className='wh-biao' {...gh}>
              {t('agent.baoGaoYanDu.guiHua.wenTi')}
            </span>
            <ol {...gh}>
              {questionRows
                .filter((row) => row.value.trim())
                .map((row) => (
                  <li key={row.id} {...gh}>
                    {row.value}
                  </li>
                ))}
            </ol>
          </div>
          <div className='wan-hang' {...gh}>
            <span className='wh-biao' {...gh}>
              {t('agent.baoGaoYanDu.guiHua.zhiBiao')}
            </span>
            <div className='chips' {...gh}>
              {metrics
                .filter((row) => row.name.trim())
                .map((row) => (
                  <span className='chip' key={row.id} {...gh}>
                    {row.name}
                    {row.unit ? <i {...gh}>{row.unit}</i> : null}
                  </span>
                ))}
            </div>
          </div>
          <div className='wan-hang' {...gh}>
            <span className='wh-biao' {...gh}>
              {t('agent.baoGaoYanDu.guiHua.sheDing')}
            </span>
            <div className='chips' {...gh}>
              <span className='chip' {...gh}>
                {extent}
              </span>
              <span className='chip' {...gh}>
                {language}
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className='gh' {...gh}>
      <div className='gh-bian' {...gh}>
        <div className='gh-yin' {...gh}>
          <img
            src='/llm-demo/source/report/zt_daiqueren.webp'
            alt=''
            aria-hidden='true'
            {...gh}
          />
          <div className='gh-md' {...gh}>
            {t('agent.baoGaoYanDu.guiHua.moRenYinDao')}
          </div>
        </div>
        <section className='kuai' {...gh}>
          <header {...gh}>
            <h4 {...gh}>
              <span className='k-hao' {...gh}>
                A
              </span>
              {t('agent.baoGaoYanDu.guiHua.wenTi')}
            </h4>
            <span className='k-ji' {...gh}>
              {questions.length}/8
            </span>
          </header>
          <ol className='wt' {...gh}>
            {questionRows.map((question, index) => (
              <li key={question.id} {...gh}>
                <span className='wt-hao' {...gh}>
                  Q{index + 1}
                </span>
                <Textarea
                  {...gh}
                  className='zi-gao'
                  rows={1}
                  maxLength={200}
                  aria-label={`${t('agent.baoGaoYanDu.guiHua.wenTi')} ${index + 1}`}
                  placeholder={t('agent.baoGaoYanDu.guiHua.wenTiZhanWei')}
                  value={question.value}
                  onChange={(event) =>
                    setQuestions(
                      questionRows.map((value, item) =>
                        item === index
                          ? { ...value, value: event.target.value }
                          : value
                      )
                    )
                  }
                />
                <Button
                  {...gh}
                  variant='ghost'
                  className='shan'
                  aria-label={`${t('agent.baoGaoYanDu.guiHua.shanChu')} Q${index + 1}`}
                  onClick={() =>
                    setQuestions(
                      questionRows.filter((_, item) => item !== index)
                    )
                  }
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                </Button>
              </li>
            ))}
          </ol>
          {questions.length < 8 ? (
            <Button
              {...gh}
              variant='ghost'
              className='tian'
              onClick={() =>
                setQuestions([
                  ...questionRows,
                  { id: newId('report-question'), value: '' },
                ])
              }
            >
              <Plus size={13} strokeWidth={1.5} />
              {t('agent.baoGaoYanDu.guiHua.tianJiaWenTi')}
            </Button>
          ) : null}
        </section>
        <section className='kuai' {...gh}>
          <header {...gh}>
            <h4 {...gh}>
              <span className='k-hao' {...gh}>
                B
              </span>
              {t('agent.baoGaoYanDu.guiHua.daGang')}
            </h4>
            <span className='k-ji' {...gh}>
              {outline.length}/14
            </span>
          </header>
          <ol className='dg' {...gh}>
            {outline.map((row, index) => (
              <li key={row.id} {...gh}>
                <span className='dg-hao' {...gh}>
                  §{index + 1}
                </span>
                <div className='dg-nei' {...gh}>
                  <Input
                    {...gh}
                    className='dg-ti'
                    maxLength={60}
                    aria-label={`${t('agent.baoGaoYanDu.guiHua.daGang')} ${index + 1}`}
                    placeholder={t('agent.baoGaoYanDu.guiHua.zhangJieZhanWei')}
                    value={row.title}
                    disabled={!settingsEditable}
                    onChange={(event) =>
                      setOutline(
                        outline.map((value, item) =>
                          item === index
                            ? { ...value, title: event.target.value }
                            : value
                        )
                      )
                    }
                  />
                  <Textarea
                    {...gh}
                    className='dg-yao zi-gao'
                    rows={1}
                    maxLength={300}
                    aria-label={`${t('agent.baoGaoYanDu.guiHua.yaoDianZhanWei')} ${index + 1}`}
                    placeholder={t('agent.baoGaoYanDu.guiHua.yaoDianZhanWei')}
                    value={row.notes}
                    disabled={!settingsEditable}
                    onChange={(event) =>
                      setOutline(
                        outline.map((value, item) =>
                          item === index
                            ? { ...value, notes: event.target.value }
                            : value
                        )
                      )
                    }
                  />
                </div>
                <div className='dg-cao' {...gh}>
                  {([-1, 1] as const).map((direction) => (
                    <Button
                      {...gh}
                      key={direction}
                      variant='ghost'
                      aria-label={`${t(direction < 0 ? 'agent.baoGaoYanDu.guiHua.shangYi' : 'agent.baoGaoYanDu.guiHua.xiaYi')} §${index + 1}`}
                      disabled={
                        !settingsEditable ||
                        index + direction < 0 ||
                        index + direction >= outline.length
                      }
                      onClick={() => {
                        const next = [...outline]
                        const destination = index + direction
                        const other = next[destination]
                        if (!other) return
                        next[destination] = row
                        next[index] = other
                        setOutline(next)
                      }}
                    >
                      {direction < 0 ? (
                        <ArrowUp size={14} />
                      ) : (
                        <ArrowDown size={14} />
                      )}
                    </Button>
                  ))}
                  <Button
                    {...gh}
                    className='shan'
                    variant='ghost'
                    disabled={!settingsEditable}
                    aria-label={`${t('agent.baoGaoYanDu.guiHua.shanChu')} §${index + 1}`}
                    onClick={() =>
                      setOutline(outline.filter((_, item) => item !== index))
                    }
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          {outline.length < 14 ? (
            <Button
              {...gh}
              variant='ghost'
              className='tian'
              disabled={!settingsEditable}
              onClick={() =>
                setOutline([
                  ...outline,
                  { id: newId('report-section'), title: '', notes: '' },
                ])
              }
            >
              <Plus size={13} />
              {t('agent.baoGaoYanDu.guiHua.tianJiaZhangJie')}
            </Button>
          ) : null}
        </section>
        <section className='kuai' {...gh}>
          <header {...gh}>
            <h4 {...gh}>
              <span className='k-hao' {...gh}>
                C
              </span>
              {t('agent.baoGaoYanDu.guiHua.zhiBiao')}
            </h4>
            <span className='k-ji' {...gh}>
              {metrics.length}/40
            </span>
          </header>
          <p className='k-shuo' {...gh}>
            {t('agent.baoGaoYanDu.guiHua.zhiBiaoShuoMing')}
          </p>
          <div className='zb-bao' {...gh}>
            <table className='zb' {...gh}>
              <thead {...gh}>
                <tr {...gh}>
                  <th className='xh' {...gh}>
                    #
                  </th>
                  <th {...gh}>{t('agent.baoGaoYanDu.guiHua.zbMing')}</th>
                  <th className='dw' {...gh}>
                    {t('agent.baoGaoYanDu.guiHua.zbDanWei')}
                  </th>
                  <th {...gh}>{t('agent.baoGaoYanDu.guiHua.zbTongYi')}</th>
                  <th {...gh}>{t('agent.baoGaoYanDu.guiHua.zbShuoMing')}</th>
                  <th className='cz' {...gh} />
                </tr>
              </thead>
              <tbody {...gh}>
                {metrics.map((row, index) => (
                  <tr key={row.id} {...gh}>
                    <td className='xh' {...gh}>
                      {String(index + 1).padStart(2, '0')}
                    </td>
                    {(['name', 'unit', 'synonyms', 'notes'] as const).map(
                      (field) => (
                        <td
                          key={field}
                          className={field === 'unit' ? 'dw' : undefined}
                          {...gh}
                        >
                          <Input
                            {...gh}
                            maxLength={
                              { name: 40, unit: 20, synonyms: 200, notes: 120 }[
                                field
                              ]
                            }
                            aria-label={`${t({ name: 'agent.baoGaoYanDu.guiHua.zbMing', unit: 'agent.baoGaoYanDu.guiHua.zbDanWei', synonyms: 'agent.baoGaoYanDu.guiHua.zbTongYi', notes: 'agent.baoGaoYanDu.guiHua.zbShuoMing' }[field] as 'agent.baoGaoYanDu.guiHua.zbMing')} ${index + 1}`}
                            value={row[field]}
                            disabled={field !== 'name' && !settingsEditable}
                            onChange={(event) =>
                              setMetrics(
                                metrics.map((value, item) =>
                                  item === index
                                    ? { ...value, [field]: event.target.value }
                                    : value
                                )
                              )
                            }
                          />
                        </td>
                      )
                    )}
                    <td className='cz' {...gh}>
                      <Button
                        {...gh}
                        variant='ghost'
                        className='shan'
                        aria-label={`${t('agent.baoGaoYanDu.guiHua.shanChu')} ${t('agent.baoGaoYanDu.guiHua.zhiBiao')} ${index + 1}`}
                        onClick={() =>
                          setMetrics(
                            metrics.filter((_, item) => item !== index)
                          )
                        }
                      >
                        <Trash2 size={14} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {metrics.length < 40 ? (
            <Button
              {...gh}
              variant='ghost'
              className='tian'
              onClick={() =>
                setMetrics([
                  ...metrics,
                  {
                    id: newId('report-metric'),
                    name: '',
                    unit: '',
                    synonyms: '',
                    notes: '',
                  },
                ])
              }
            >
              <Plus size={13} />
              {t('agent.baoGaoYanDu.guiHua.tianJiaZhiBiao')}
            </Button>
          ) : null}
        </section>
        <section className='kuai she' {...gh}>
          <div className='she-xiang' {...gh}>
            <span className='she-ming' {...gh}>
              {t('agent.baoGaoYanDu.guiHua.pianFu')}
            </span>
            <div
              className='duan'
              role='group'
              aria-label={t('agent.baoGaoYanDu.guiHua.pianFu')}
              {...gh}
            >
              {(
                [
                  { value: '精简', key: 'jingJian' },
                  { value: '标准', key: 'biaoZhun' },
                  { value: '详尽', key: 'xiangJin' },
                ] as const
              ).map((option) => (
                <Button
                  {...gh}
                  key={option.value}
                  variant='ghost'
                  className={
                    extent === option.value ||
                    (option.value === '标准' && extent === 'agents.standard')
                      ? 'on'
                      : ''
                  }
                  aria-pressed={
                    extent === option.value ||
                    (option.value === '标准' && extent === 'agents.standard')
                  }
                  disabled={!settingsEditable}
                  onClick={() =>
                    props.onSettingsChange?.({ extent: option.value })
                  }
                >
                  {t(`agent.baoGaoYanDu.pianFu.${option.key}`)}
                </Button>
              ))}
            </div>
          </div>
          <div className='she-xiang' {...gh}>
            <span className='she-ming' {...gh}>
              {t('agent.baoGaoYanDu.guiHua.yuYan')}
            </span>
            <div
              className='duan'
              role='group'
              aria-label={t('agent.baoGaoYanDu.guiHua.yuYan')}
              {...gh}
            >
              {(
                [
                  { value: '简体中文', key: 'jianTi' },
                  { value: '繁體中文', key: 'fanTi' },
                  { value: 'English', key: 'yingWen' },
                ] as const
              ).map((option) => (
                <Button
                  {...gh}
                  key={option.value}
                  variant='ghost'
                  className={
                    language === option.value ||
                    (option.value === '简体中文' && language === '中文')
                      ? 'on'
                      : ''
                  }
                  aria-pressed={
                    language === option.value ||
                    (option.value === '简体中文' && language === '中文')
                  }
                  disabled={!settingsEditable}
                  onClick={() =>
                    props.onSettingsChange?.({ outputLanguage: option.value })
                  }
                >
                  {t(`agent.baoGaoYanDu.yuYan.${option.key}`)}
                </Button>
              ))}
            </div>
          </div>
        </section>
        <section className='yg' {...gh}>
          <header {...gh}>
            <Wallet size={15} />
            <h4 {...gh}>{t('agent.baoGaoYanDu.yuGu.biaoTi')}</h4>
          </header>
          <p className='yg-shuo' {...gh}>
            {t('agent.baoGaoYanDu.yuGu.wuFa')}
          </p>
        </section>
        <div className='action-row' {...gh}>
          <Button
            {...qra}
            className='qra'
            disabled={!canConfirm || !withinLimits}
            onClick={props.onAdvance}
          >
            <span className='qra-jiao' aria-hidden='true' {...qra} />
            <Check size={16} strokeWidth={1.75} />
            <span {...qra}>{t('agent.baoGaoYanDu.guiHua.queRen')}</span>
            <ArrowRight className='qra-jian' size={15} strokeWidth={1.75} />
          </Button>
        </div>
        {!canConfirm || !withinLimits ? (
          <p role='status' {...gh}>
            {t('agent.baoGaoYanDu.guiHua.zhiShaoYiXiang')}
          </p>
        ) : null}
      </div>
    </div>
  )
}
