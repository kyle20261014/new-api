import { Download, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { MODELS } from '../data/catalog'
import { FEATURES, FEATURE_MODULE_COUNTS } from '../data/features'
import { ISSUES } from '../data/issues'
import { Tabs, useT } from './common'
import { Dialog } from './dialog'

type CoverageTab = 'features' | 'issues' | 'models'

export function CoverageDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, n } = useT()
  const [tab, setTab] = useState<CoverageTab>('features')
  const [query, setQuery] = useState('')
  const [module, setModule] = useState('all')
  const [limit, setLimit] = useState(60)
  const modules = Object.entries(FEATURE_MODULE_COUNTS)
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return FEATURES.filter((feature) => {
      if (module !== 'all' && feature.module !== module) return false
      if (!normalized) return true
      return `${feature.function} ${feature.entry} ${feature.module} ${feature.id}`
        .toLowerCase()
        .includes(normalized)
    })
  }, [query, module])
  const modelFiltered = MODELS.filter(
    (model) =>
      !query.trim() ||
      `${model.name} ${model.vendor} ${model.category}`
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  )

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('coverage.title')}
      description={t('coverage.subtitle')}
      contentClassName='sm:max-w-6xl'
    >
      <div className='coverage-stats'>
        <div>
          <strong>{n(FEATURES.length)}</strong>
          <span>{t('coverage.features')}</span>
        </div>
        <div>
          <strong>{MODELS.length}</strong>
          <span>{t('coverage.models')}</span>
        </div>
        <div>
          <strong>{ISSUES.length}</strong>
          <span>{t('coverage.issues')}</span>
        </div>
        <div>
          <strong>{modules.length}</strong>
          <span>{t('coverage.module')}</span>
        </div>
      </div>
      <p className='coverage-source-note'>{t('coverage.sourceNote')}</p>
      <div className='coverage-toolbar'>
        <Tabs
          value={tab}
          onChange={setTab}
          ariaLabel={t('coverage.title')}
          options={[
            { value: 'features', label: t('coverage.features') },
            { value: 'issues', label: t('coverage.issues') },
            { value: 'models', label: t('coverage.models') },
          ]}
        />
        <label className='model-search' style={{ maxWidth: 260 }}>
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
          />
        </label>
        {tab === 'features' ? (
          <select
            className='filter-select'
            value={module}
            onChange={(event) => setModule(event.target.value)}
            aria-label={t('coverage.module')}
          >
            <option value='all'>{t('common.all')}</option>
            {modules.map(([name, count]) => (
              <option key={name} value={name}>
                {name} ({count})
              </option>
            ))}
          </select>
        ) : null}
        <a
          className='mini-button'
          href='/llm-demo/feature-register.json'
          download='feature-register.json'
        >
          <Download size={11} /> {t('coverage.fullJson')}
        </a>
      </div>
      {tab === 'features' ? (
        <>
          <div className='table-scroll coverage-table-wrap'>
            <table className='coverage-table'>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{t('coverage.module')}</th>
                  <th>{t('coverage.verification')}</th>
                  <th>{t('common.details')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, limit).map((feature) => (
                  <tr key={feature.id}>
                    <td>
                      <code>{feature.id}</code>
                    </td>
                    <td>{feature.module}</td>
                    <td>
                      <span className='coverage-verification'>
                        {feature.verification || '—'}
                      </span>
                    </td>
                    <td>
                      <details>
                        <summary>{feature.function}</summary>
                        <div className='coverage-detail'>
                          <p>
                            <b>{t('coverage.acceptance')}:</b>{' '}
                            {feature.acceptance.join('、') || '—'}
                          </p>
                          <p>
                            <b>entry:</b> {feature.entry}
                          </p>
                          <p>
                            <b>gap:</b> {feature.gap || '—'}
                          </p>
                          <p>
                            <b>evidence:</b>{' '}
                            {feature.evidence.join(', ') || '—'}
                          </p>
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > limit ? (
            <button
              type='button'
              className='secondary-button'
              style={{ marginTop: 8 }}
              onClick={() => setLimit((value) => value + 100)}
            >
              +100 ({filtered.length - limit})
            </button>
          ) : null}
        </>
      ) : null}
      {tab === 'issues' ? (
        <div className='issue-list'>
          {ISSUES.map((issue) => (
            <div className='issue-card' key={issue.id}>
              <div className='issue-head'>
                <strong>
                  {issue.id} · {issue.title}
                </strong>
              </div>
              <p>{issue.statement}</p>
              <div className='issue-handling'>{issue.handling}</div>
            </div>
          ))}
        </div>
      ) : null}
      {tab === 'models' ? (
        <div className='model-picker-grid'>
          {modelFiltered.map((model) => (
            <div className='model-picker-card' key={model.id}>
              <div className='model-picker-name'>{model.name}</div>
              <div className='model-picker-vendor'>
                {model.vendor} · {model.category}
                {model.rating === null ? '' : ` · ${model.rating}%`}
              </div>
              <p className='model-picker-desc'>{model.description}</p>
            </div>
          ))}
        </div>
      ) : null}
    </Dialog>
  )
}
