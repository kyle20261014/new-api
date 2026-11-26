import { AUDIO_MODEL_CONFIGS } from '../data/audio-models'
import { MODELS } from '../data/catalog'
import { IMAGE_MODEL_CONFIGS } from '../data/image-models'
import { SOURCE_MODEL_GUIDES } from '../data/model-guides'
import { VIDEO_MODEL_CONFIGS } from '../data/video-models'
import { paramLabel, paramOption } from '../lib/param-display'
import { useDemoStore } from '../store'
import { useT } from './common'
import { Dialog } from './dialog'

import '../model-guide-source.css'

export function ModelGuideDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, language } = useT()
  const activeModelId = useDemoStore((state) => state.activeModelId)
  const model = MODELS.find((item) => item.id === activeModelId)
  if (!model) return null

  const image = IMAGE_MODEL_CONFIGS[model.id]
  const video = VIDEO_MODEL_CONFIGS[model.id]
  const audio = AUDIO_MODEL_CONFIGS[model.id]
  const fields = image?.fields ?? video?.fields ?? audio?.fields ?? []
  const guide = SOURCE_MODEL_GUIDES[model.id]

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={guide?.name ?? model.name}
      description={t('guide.quickStart')}
      headerIcon={
        <div className='header-icon-premium'>
          <div className='icon-ring' />
          <svg viewBox='0 0 24 24' fill='none'>
            <circle
              cx='12'
              cy='12'
              r='10'
              stroke='currentColor'
              strokeWidth='1.5'
            />
            <path
              d='M12 7v1'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
            />
            <path
              d='M12 11v6'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
            />
          </svg>
        </div>
      }
      contentClassName='source-model-guide modal-container-premium'
      headerClassName='modal-header-premium'
      headingClassName='header-text'
      titleClassName='modal-title-premium'
      descriptionClassName='modal-subtitle'
      bodyClassName='modal-content-premium'
      closeClassName='close-btn-premium'
      footerClassName='modal-footer-premium'
      footer={
        <button
          type='button'
          className='footer-btn-premium'
          onClick={() => onOpenChange(false)}
        >
          <span className='btn-text'>{t('guide.goTry')}</span>
          <span className='btn-shine' aria-hidden='true' />
        </button>
      }
    >
      <div className='modal-top-line' aria-hidden='true' />
      {guide ? (
        <article className='content-html-premium' lang='zh-CN'>
          <h2>{guide.heading}</h2>
          <p>
            {guide.intro.map((part) =>
              part.strong ? (
                <strong key={part.text}>{part.text}</strong>
              ) : (
                <span key={part.text}>{part.text}</span>
              )
            )}
          </p>
          {guide.sections.map((section) => {
            const content = (
              <>
                {section.quote ? (
                  <p>
                    <strong>{section.title}</strong>
                  </p>
                ) : (
                  <h3>{section.title}</h3>
                )}
                {section.paragraph ? <p>{section.paragraph}</p> : null}
                {section.items ? (
                  <ul>
                    {section.items.map((item) => (
                      <li key={item.label}>
                        <strong>{item.label}</strong>：{item.text}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            )
            return section.quote ? (
              <blockquote key={section.title}>{content}</blockquote>
            ) : (
              <section key={section.title}>{content}</section>
            )
          })}
          {guide.summary ? (
            <p>
              一句话总结：<strong>{guide.summary}</strong>
            </p>
          ) : null}
        </article>
      ) : (
        <div className='content-html-premium'>
          <p>{t('guide.unrecorded')}</p>
          {fields.length > 0 ? (
            <div className='model-guide-block'>
              <span className='section-label'>{t('guide.params')}</span>
              <div className='model-guide-fields'>
                {fields.map((field) => (
                  <span className='param-pill' key={field.key}>
                    {paramLabel(field, language)} ·{' '}
                    {paramOption(field.defaultValue, language)}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Dialog>
  )
}
