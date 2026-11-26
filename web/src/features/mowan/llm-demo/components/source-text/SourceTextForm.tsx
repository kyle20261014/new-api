import { createElement, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import type {
  SourceTextDefinition,
  SourceTextField,
  SourceTextIcon,
} from '../../data/source-text-forms'
import { useT } from '../common'
import {
  selectTextField,
  textList,
  textValue,
  type TextForm,
} from './text-state'

function svgProps(attrs: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attrs).map(([key, value]) => {
      const names: Record<string, string> = {
        class: 'className',
        'stroke-width': 'strokeWidth',
        'stroke-linecap': 'strokeLinecap',
        'stroke-linejoin': 'strokeLinejoin',
      }
      return [names[key] ?? key, value]
    })
  )
}

export function SourceTextSvg(props: {
  icon?: SourceTextIcon
  scope: string
}): ReactNode {
  if (!props.icon) return null
  const scope = { [props.scope]: '' }
  return createElement(
    'svg',
    { ...svgProps(props.icon.attrs), ...scope, 'aria-hidden': true },
    props.icon.children.map((child, index) =>
      createElement(child.tag, {
        ...svgProps(child.attrs),
        ...scope,
        key: index,
      })
    )
  )
}

export function SourceTextHero(props: {
  definition: SourceTextDefinition
}): ReactNode {
  const { t } = useT()
  const d = props.definition
  const s = { [d.scope]: '' }
  return (
    <div className='sts2-hero' {...s}>
      <div className='sts2-hero-guang' {...s} />
      <div className='sts2-hero-suo' {...s}>
        <div className='sts2-hero-logo' {...s}>
          <img src={`/llm-demo/source/${d.variant}.svg`} alt='' {...s} />
          <span className='sts2-hero-logo-shan' {...s} />
        </div>
        <div className='sts2-hero-wen' {...s}>
          <div className='sts2-hero-meixian' {...s}>
            <span className='sts2-hero-meixian-dian' {...s} />
            <span className='sts2-hero-meixian-wen' {...s}>
              {t(d.badge)}
            </span>
          </div>
          <h1 className='sts2-hero-biaoti' {...s}>
            <span className='sts2-hero-biaoti-wen' {...s}>
              {t(d.title)}
            </span>
            <span className='sts2-hero-s2' {...s}>
              S2
            </span>
          </h1>
        </div>
      </div>
      <div className='sts2-hero-nengli' {...s}>
        {d.capabilities.map((key, index) => (
          <span key={key} className='source-text-capability'>
            <span className='sts2-hero-nengli-ge' hidden={!index} {...s} />
            <span className='sts2-hero-nengli-xiang' {...s}>
              {t(key)}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}

export function SourceTextForm(props: {
  definition: SourceTextDefinition
  form: TextForm
  onChange: (form: TextForm, field?: SourceTextField, value?: string) => void
}): ReactNode {
  const { t } = useT()
  const d = props.definition
  const s = { [d.scope]: '' }
  const study = d.variant === 'xiaoshuo' && props.form.intent === '拆书学文风'
  const patch = (key: string, value: string | string[]) =>
    props.onChange({ ...props.form, [key]: value })
  return (
    <section className='sts2-caozuoqu' {...s}>
      <div className='sts2-caozuoqu-guang' {...s} />
      <header className='sts2-caozuoqu-tou' {...s}>
        <div className='sts2-caozuoqu-icon' {...s}>
          <SourceTextSvg icon={d.icons[0]} scope={d.scope} />
        </div>
        <div className='sts2-caozuoqu-wen' {...s}>
          <div className='sts2-caozuoqu-biaoti' {...s}>
            {t(d.heading)}
          </div>
          <div className='sts2-caozuoqu-fubiaoti' {...s}>
            {t(d.description)}
          </div>
        </div>
      </header>
      <div className='sts2-rukou' {...s}>
        {d.fields.map((field, index) => {
          if (study && field.id !== 'intent') return null
          const options =
            field.id === 'size' && !field.options.length
              ? (d.sizes[textValue(props.form, 'type')] ?? [])
              : field.options
          if (field.id === 'size' && !options.length) return null
          const inputId = `source-text-${d.variant}-${field.id}`
          const customKey =
            field.id === 'province' ? 'provinceCustom' : 'custom'
          const isText = !options.length
          return (
            <div
              className='sts2-rukou-hang'
              key={field.id}
              role='group'
              aria-labelledby={`${inputId}-label`}
              {...s}
            >
              <div className='sts2-rukou-biao' {...s}>
                <div className='sts2-rukou-icon-wrap' {...s}>
                  <SourceTextSvg icon={d.icons[index + 1]} scope={d.scope} />
                </div>
                <label
                  id={`${inputId}-label`}
                  htmlFor={field.placeholder ? inputId : undefined}
                  className='sts2-rukou-biao-wen'
                  {...s}
                >
                  {t(field.label)}
                </label>
              </div>
              <div className='sts2-rukou-qu' {...s}>
                <div className='sts2-rukou-chips' {...s}>
                  {options.map((option) => {
                    const selected = field.multiple
                      ? textList(props.form, field.id).includes(option.value)
                      : props.form[field.id] === option.value
                    return (
                      <Button
                        type='button'
                        variant='ghost'
                        key={option.value}
                        className={`sts2-rukou-chip ${selected ? 'sts2-rukou-chip-active' : ''}`}
                        title={option.hint ? t(option.hint) : undefined}
                        aria-pressed={selected}
                        onClick={() =>
                          props.onChange(
                            selectTextField(props.form, field, option.value),
                            field,
                            option.value
                          )
                        }
                        {...s}
                      >
                        {selected ? (
                          <svg
                            className='sts2-rukou-gou'
                            viewBox='0 0 12 12'
                            fill='none'
                            aria-hidden='true'
                            {...s}
                          >
                            <path
                              d='M2 6.5L4.5 9L10 3'
                              stroke='currentColor'
                              strokeWidth='1.8'
                              strokeLinecap='round'
                              strokeLinejoin='round'
                              {...s}
                            />
                          </svg>
                        ) : null}
                        <span {...s}>{t(option.label)}</span>
                      </Button>
                    )
                  })}
                  {field.placeholder ? (
                    <Input
                      id={inputId}
                      className='sts2-rukou-shuru'
                      maxLength={50}
                      placeholder={t(field.placeholder)}
                      value={textValue(
                        props.form,
                        isText ? field.id : customKey
                      )}
                      onChange={(event) => {
                        const next = {
                          ...props.form,
                          [isText ? field.id : customKey]: event.target.value,
                        }
                        if (field.id === 'province') next.province = ''
                        props.onChange(next)
                      }}
                      {...s}
                    />
                  ) : null}
                </div>
              </div>
            </div>
          )
        })}
        {study ? (
          <div className='source-text-study'>
            <fieldset>
              <legend>{t('sourceText.bookProjects')}</legend>
              {(['提炼文风', '拆解结构'] as const).map((value, index) => (
                <Button
                  type='button'
                  variant='ghost'
                  key={value}
                  className='sts2-rukou-chip'
                  title={t(
                    index === 0
                      ? 'agent.wenBenS2.xiaoshuo.chaiShuXueXi.shangChuan.tiLianShuoMing'
                      : 'agent.wenBenS2.xiaoshuo.chaiShuXueXi.shangChuan.chaiJieShuoMing'
                  )}
                  aria-pressed={textList(props.form, 'projects').includes(
                    value
                  )}
                  onClick={() =>
                    patch(
                      'projects',
                      textList(props.form, 'projects').includes(value)
                        ? textList(props.form, 'projects').filter(
                            (item) => item !== value
                          )
                        : [...textList(props.form, 'projects'), value]
                    )
                  }
                  {...s}
                >
                  {t(
                    index === 0
                      ? 'agent.wenBenS2.xiaoshuo.chaiShuXueXi.shangChuan.tiLian'
                      : 'agent.wenBenS2.xiaoshuo.chaiShuXueXi.shangChuan.chaiJie'
                  )}
                </Button>
              ))}
            </fieldset>
            <label htmlFor='source-text-manuscript'>
              {t('agent.wenBenS2.xiaoshuo.chaiShuXueXi.shangChuan.zhanTie')}
            </label>
            <Textarea
              id='source-text-manuscript'
              placeholder={t(
                'agent.wenBenS2.xiaoshuo.chaiShuXueXi.shangChuan.zhanTieZhanWei'
              )}
              value={textValue(props.form, 'manuscript')}
              onChange={(event) => patch('manuscript', event.target.value)}
            />
            <p>
              {t('agent.wenBenS2.xiaoshuo.chaiShuXueXi.shangChuan.banQuan')}
            </p>
          </div>
        ) : null}
      </div>
      {d.note ? (
        <p className='gss2-fanwei-tishi' {...s}>
          {t(d.note)}
        </p>
      ) : null}
    </section>
  )
}
