import {
  Brain,
  ChevronRight,
  ImagePlus,
  Moon,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useState } from 'react'

import { newId } from '../lib/format'
import { createTidyRecord, planTidy } from '../lib/memory-tidy'
import { useDemoStore } from '../store'
import { useT } from './common'
import { Dialog } from './dialog'

const INTERVIEW = [
  { categoryKey: 'memory.categoryWork', questionKey: 'memory.questionWork' },
  {
    categoryKey: 'memory.categoryPreference',
    questionKey: 'memory.questionPreference',
  },
  { categoryKey: 'memory.categoryAvoid', questionKey: 'memory.questionAvoid' },
] as const

type MemoryView = 'list' | 'tidy' | 'interview'

export function MemoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useT()
  const memories = useDemoStore((state) => state.memories)
  const tidyRecords = useDemoStore((state) => state.tidyRecords)
  const addMemory = useDemoStore((state) => state.addMemory)
  const updateMemory = useDemoStore((state) => state.updateMemory)
  const removeMemory = useDemoStore((state) => state.removeMemory)
  const applyTidy = useDemoStore((state) => state.applyTidy)
  const undoRecord = useDemoStore((state) => state.undoRecord)
  const [view, setView] = useState<MemoryView>('list')
  const [adding, setAdding] = useState(false)
  const [category, setCategory] = useState('')
  const [content, setContent] = useState('')
  const [imageUrl, setImageUrl] = useState<string | undefined>()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [interviewStep, setInterviewStep] = useState(0)
  const [interviewAnswer, setInterviewAnswer] = useState('')

  const saveNew = () => {
    if (!content.trim()) return
    addMemory({
      id: newId('memory'),
      category: category.trim() || t('memory.uncategorized'),
      content: content.trim(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      imageUrl,
      source: 'manual',
    })
    setContent('')
    setCategory('')
    setImageUrl(undefined)
    setAdding(false)
  }

  const tidy = () => {
    if (memories.length === 0) return
    const plan = planTidy(memories, 'manual')
    applyTidy(
      createTidyRecord(
        plan,
        plan.removed.length > 0
          ? t('memory.tidyMerged', { count: plan.removed.length })
          : t('memory.tidyClean'),
        'manual'
      )
    )
  }

  const answerInterview = () => {
    if (!interviewAnswer.trim()) return
    const question = INTERVIEW[interviewStep]
    addMemory({
      id: newId('memory'),
      category: t(question.categoryKey),
      content: interviewAnswer.trim(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      source: 'interview',
    })
    setInterviewAnswer('')
    if (interviewStep >= INTERVIEW.length - 1) {
      setInterviewStep(0)
      setView('list')
    } else {
      setInterviewStep((step) => step + 1)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('memory.title')}
      description={t('memory.subtitle')}
      headerIcon={
        <span className='memory-head-icon'>
          <Brain size={17} />
        </span>
      }
      headingClassName='memory-head-copy'
      headerActions={
        <button
          type='button'
          className='memory-add'
          onClick={() => {
            setAdding(true)
            setView('list')
          }}
        >
          <Plus size={12} /> {t('memory.add')}
        </button>
      }
      titleClassName='memory-head-slot'
      headerClassName='memory-head-wrap'
      contentClassName='memory-dialog sm:max-w-[460px]'
      bodyClassName='memory-body'
    >
      <button
        type='button'
        className='memory-tidy-entry'
        onClick={() =>
          setView((current) => (current === 'tidy' ? 'list' : 'tidy'))
        }
      >
        <Moon size={14} className='memory-tidy-icon' />
        <strong>{t('memory.records')}</strong>
        <span>{t('memory.tidyEntryDesc')}</span>
        <ChevronRight size={14} className='memory-tidy-chevron' />
      </button>

      {view === 'tidy' ? (
        <div className='memory-tidy-view'>
          <div className='memory-tidy-copy'>
            <strong>{t('memory.tidyTitle')}</strong>
            <p>{t('memory.tidyDesc')}</p>
          </div>
          <button
            type='button'
            className='memory-gradient-button'
            onClick={tidy}
            disabled={memories.length === 0}
          >
            <Sparkles size={13} /> {t('memory.tidyNow')}
          </button>
          <div className='memory-records'>
            {tidyRecords.length === 0 ? (
              <p className='memory-empty-note'>{t('memory.noRecords')}</p>
            ) : (
              tidyRecords.map((record) => (
                <div className='memory-record' key={record.id}>
                  <div>
                    <div className='memory-record-summary'>
                      {record.summary}
                    </div>
                    <span className='memory-record-meta'>
                      {record.before} → {record.after}
                    </span>
                  </div>
                  <button
                    type='button'
                    className='text-button'
                    onClick={() => undoRecord(record)}
                  >
                    <Undo2 size={11} /> {t('memory.undo')}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {view === 'interview' ? (
        <div className='memory-interview'>
          <div className='memory-interview-step'>
            {t('memory.question', {
              current: interviewStep + 1,
              total: INTERVIEW.length,
            })}
          </div>
          <p className='memory-interview-question'>
            {t(INTERVIEW[interviewStep].questionKey)}
          </p>
          <textarea
            className='form-textarea'
            value={interviewAnswer}
            onChange={(event) => setInterviewAnswer(event.target.value)}
            placeholder={t('memory.answer')}
          />
          <div className='memory-interview-actions'>
            <button
              type='button'
              className='memory-gradient-button'
              onClick={answerInterview}
            >
              {t('memory.answerSave')}
            </button>
            <button
              type='button'
              className='secondary-button'
              onClick={() => {
                setInterviewStep(0)
                setInterviewAnswer('')
                setView('list')
              }}
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      ) : null}

      {view === 'list' ? (
        <>
          {adding ? (
            <div className='memory-form'>
              <input
                className='form-input'
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                placeholder={t('memory.category')}
                aria-label={t('memory.category')}
              />
              <textarea
                className='form-textarea'
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder={t('memory.content')}
                aria-label={t('memory.content')}
              />
              <div className='memory-form-actions'>
                <label className='memory-image-button'>
                  <ImagePlus size={12} /> {t('memory.image')}
                  <input
                    type='file'
                    accept='image/*'
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (!file) return
                      const reader = new FileReader()
                      reader.onload = () => setImageUrl(String(reader.result))
                      reader.readAsDataURL(file)
                    }}
                  />
                </label>
                <button
                  type='button'
                  className='memory-gradient-button'
                  onClick={saveNew}
                >
                  {t('common.save')}
                </button>
                <button
                  type='button'
                  className='secondary-button'
                  onClick={() => {
                    setAdding(false)
                    setImageUrl(undefined)
                  }}
                >
                  {t('common.cancel')}
                </button>
              </div>
              {imageUrl ? (
                <img src={imageUrl} alt='' className='memory-form-image' />
              ) : null}
            </div>
          ) : null}

          <div className='memory-panel' data-empty={memories.length === 0}>
            {memories.length === 0 ? (
              <div className='memory-empty'>
                <span className='memory-empty-icon'>
                  <Sparkles size={19} />
                </span>
                <strong>{t('memory.emptyTitle')}</strong>
                <p>{t('memory.emptyDesc')}</p>
                <button
                  type='button'
                  className='memory-gradient-button memory-interview-cta'
                  onClick={() => setView('interview')}
                >
                  <svg
                    xmlns='http://www.w3.org/2000/svg'
                    width='13'
                    height='13'
                    viewBox='0 0 24 24'
                    fill='none'
                    stroke='currentColor'
                    strokeWidth='3.2'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    aria-hidden='true'
                  >
                    <path d='M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719' />
                    <path d='M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' />
                    <path d='M12 17h.01' />
                  </svg>{' '}
                  {t('memory.interview')}
                </button>
              </div>
            ) : (
              <div className='memory-cards'>
                {memories.map((memory) => (
                  <div className='memory-card' key={memory.id}>
                    <span className='memory-category'>{memory.category}</span>
                    {editingId === memory.id ? (
                      <div className='memory-edit'>
                        <textarea
                          className='form-textarea'
                          value={editText}
                          onChange={(event) => setEditText(event.target.value)}
                        />
                        <div className='memory-form-actions'>
                          <button
                            type='button'
                            className='memory-gradient-button'
                            onClick={() => {
                              updateMemory(memory.id, {
                                content: editText,
                                updatedAt: Date.now(),
                              })
                              setEditingId(null)
                            }}
                          >
                            {t('common.save')}
                          </button>
                          <button
                            type='button'
                            className='secondary-button'
                            onClick={() => setEditingId(null)}
                          >
                            {t('common.cancel')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className='memory-content'>{memory.content}</div>
                    )}
                    {memory.imageUrl ? (
                      <img
                        src={memory.imageUrl}
                        alt=''
                        className='memory-card-image'
                      />
                    ) : null}
                    <div className='memory-actions'>
                      <button
                        type='button'
                        className='text-button'
                        onClick={() => {
                          setEditingId(memory.id)
                          setEditText(memory.content)
                        }}
                      >
                        <Pencil size={10} /> {t('common.edit')}
                      </button>
                      <button
                        type='button'
                        className='text-button'
                        onClick={() => removeMemory(memory.id)}
                      >
                        <Trash2 size={10} /> {t('common.delete')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </Dialog>
  )
}
