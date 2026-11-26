import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import {
  independentInitial,
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { independentKey } from '../../i18n/source-independent-messages'
import { newId } from '../../lib/format'
import { deleteAgentRunWithTasks } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import { useT } from '../common'
import { Dialog } from '../dialog'
import { independentScope as scope } from './source-scope'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

interface LocalProject {
  id: string
  name: string
  description: string
  snapshot: SourceIndependentSnapshot
  chapters: AgentRun[]
}
export function ProjectDirectory(props: IndependentFamilyProps) {
  const { t, n } = useT()
  const runs = useDemoStore((state) => state.agentRuns)
  const activeId = useDemoStore((state) => state.activeAgentRunId)
  const [collapsed, setCollapsed] = useState(false)
  const [expanded, setExpanded] = useState('')
  const [dialog, setDialog] = useState<'project' | 'chapter' | null>(null)
  const [target, setTarget] = useState<LocalProject | null>(null)
  const [editingChapter, setEditingChapter] = useState<AgentRun | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [style, setStyle] = useState('')
  const [ratio, setRatio] = useState('16:9')
  const [policy, setPolicy] = useState('smart_best')
  const [chapterNumber, setChapterNumber] = useState(1)
  const [deletion, setDeletion] = useState<{
    project: LocalProject
    chapterId?: string
  } | null>(null)
  const grouped = new Map<string, LocalProject>()
  for (const run of runs) {
    if (
      run.agentId !== props.id ||
      !isSourceIndependentSnapshot(run.independent)
    ) {
      continue
    }
    const snapshot = run.independent,
      id = String(snapshot.form.projectId ?? '')
    if (!id) continue
    let project = grouped.get(id)
    if (!project) {
      project = {
        id,
        name: String(snapshot.form.project),
        description: String(snapshot.form.projectDescription ?? ''),
        snapshot,
        chapters: [],
      }
      grouped.set(id, project)
    }
    const chapterId = String(snapshot.form.chapterId ?? '')
    if (
      chapterId &&
      !project.chapters.some(
        (chapter) => chapter.independent?.form.chapterId === chapterId
      )
    ) {
      project.chapters.push(run)
    }
  }
  const projects = [...grouped.values()]
  const s = scope('manju-s2', 'XiangMuMianBan')
  const openProject = (project?: LocalProject) => {
    setTarget(project ?? null)
    setEditing(!!project)
    setName(project?.name ?? '')
    setDescription(project?.description ?? '')
    setStyle(String(project?.snapshot.form.style ?? ''))
    setRatio(String(project?.snapshot.form.ratio ?? '16:9'))
    setPolicy(String(project?.snapshot.form.channelPolicy ?? 'smart_best'))
    setDialog('project')
  }
  const openChapter = (project: LocalProject, chapter?: AgentRun) => {
    setTarget(project)
    setEditingChapter(chapter ?? null)
    setName(String(chapter?.independent?.form.title ?? ''))
    setChapterNumber(
      chapter
        ? Number(chapter.independent?.form.chapter)
        : Math.max(
            0,
            ...project.chapters.map(
              (item) => Number(item.independent?.form.chapter) || 0
            )
          ) + 1
    )
    setDialog('chapter')
  }
  const saveRun = (snapshot: SourceIndependentSnapshot) => {
    const id = newId('project-run')
    const run: AgentRun = {
      id,
      agentId: props.id,
      input: String(snapshot.form.prompt ?? ''),
      stage: 0,
      status: 'complete',
      automatic: false,
      createdAt: Date.now(),
      pages: 0,
      materialIds: snapshot.materials.flatMap((material) =>
        material.assetId ? [material.assetId] : []
      ),
      independent: snapshot,
    }
    useDemoStore.getState().addAgentRun(run)
    useDemoStore.setState({ activeAgentRunId: id })
    setDialog(null)
  }
  const save = () => {
    if (!name.trim()) return
    if (dialog === 'project') {
      const snapshot =
        editing && target ? target.snapshot : independentInitial(props.id)
      const projectId = target?.id ?? newId('project')
      saveRun({
        ...snapshot,
        form: {
          ...snapshot.form,
          projectId,
          project: name.trim(),
          projectDescription: description,
          style,
          ratio,
          channelPolicy: policy,
        },
      })
      setExpanded(projectId)
    } else if (target) {
      const previous = editingChapter?.independent
      const snapshot =
        previous && isSourceIndependentSnapshot(previous)
          ? previous
          : {
              ...target.snapshot,
              nodes: [],
              edges: [],
              outputs: [],
              regions: [],
            }
      saveRun({
        ...snapshot,
        form: {
          ...snapshot.form,
          projectId: target.id,
          project: target.name,
          chapterId: previous?.form.chapterId ?? newId('chapter'),
          chapter: chapterNumber,
          title: name.trim(),
          prompt: previous?.form.prompt ?? '',
        },
      })
      setExpanded(target.id)
    }
  }
  const remove = () => {
    if (!deletion) return
    const store = useDemoStore.getState()
    for (const run of store.agentRuns) {
      if (
        run.agentId !== props.id ||
        !isSourceIndependentSnapshot(run.independent) ||
        run.independent.form.projectId !== deletion.project.id
      ) {
        continue
      }
      if (
        deletion.chapterId &&
        run.independent.form.chapterId !== deletion.chapterId
      ) {
        continue
      }
      deleteAgentRunWithTasks(run.id)
    }
    setDeletion(null)
  }
  const openAssets = (project: LocalProject) => {
    const chapter = project.chapters[0]
    if (!chapter || !isSourceIndependentSnapshot(chapter.independent)) return
    const store = useDemoStore.getState()
    store.updateAgentRun(chapter.id, {
      independent: { ...chapter.independent, tab: 'assets' },
    })
    useDemoStore.setState({ activeAgentRunId: chapter.id })
  }
  return (
    <aside
      className={`xiangmu-container independent-project-directory ${collapsed ? 'is-collapsed' : ''}`}
      {...s}
    >
      <header className='panel-header' {...s}>
        <Button className='new-btn' onClick={() => openProject()} {...s}>
          <svg
            width='14'
            height='14'
            viewBox='0 0 24 24'
            aria-hidden='true'
            {...s}
          >
            <path
              d='M12 5V19M5 12H19'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              {...s}
            />
          </svg>
          {t('ind.newProject')}
        </Button>
        <Button
          className='collapse-btn'
          variant='ghost'
          aria-expanded={!collapsed}
          aria-label={t('ind.directory')}
          onClick={() => setCollapsed(!collapsed)}
          {...s}
        >
          {collapsed ? '›' : '‹'}
        </Button>
      </header>
      {!collapsed && (
        <div className='list-wrapper' {...s}>
          {!projects.length && (
            <p className='empty-state' {...s}>
              {t('ind.projectEmpty')}
            </p>
          )}
          {projects.map((project) => (
            <section
              key={project.id}
              className={`project-card ${expanded === project.id ? 'expanded' : ''}`}
              {...s}
            >
              <div className='card-header' {...s}>
                <Button
                  variant='ghost'
                  className='project-name'
                  aria-expanded={expanded === project.id}
                  onClick={() =>
                    setExpanded(expanded === project.id ? '' : project.id)
                  }
                  {...s}
                >
                  {project.name}
                </Button>
                <span className='chapter-count' {...s}>
                  {n(project.chapters.length)}
                </span>
                <div className='card-actions' {...s}>
                  <Button
                    variant='ghost'
                    aria-label={t('ind.editProject')}
                    onClick={() => openProject(project)}
                    {...s}
                  >
                    ✎
                  </Button>
                  <Button
                    variant='ghost'
                    aria-label={t('ind.delete')}
                    onClick={() => setDeletion({ project })}
                    {...s}
                  >
                    ×
                  </Button>
                </div>
              </div>
              {expanded === project.id && (
                <div className='card-body' {...s}>
                  <p className='project-desc' {...s}>
                    {project.description}
                  </p>
                  <div className='resource-grid' {...s}>
                    <Button
                      className='resource-card asset'
                      variant='outline'
                      onClick={() => openAssets(project)}
                      {...s}
                    >
                      {t('ind.assets')}
                    </Button>
                    <Button
                      className='resource-card style'
                      variant='outline'
                      onClick={() => openProject(project)}
                      {...s}
                    >
                      {t('ind.style')}:{' '}
                      {String(project.snapshot.form.style ?? '')}
                    </Button>
                  </div>
                  <div className='chapters-header' {...s}>
                    <span {...s}>{t('ind.tab.chapters')}</span>
                    <Button
                      className='add-chapter-btn'
                      variant='ghost'
                      onClick={() => openChapter(project)}
                      {...s}
                    >
                      {t('ind.newChapter')}
                    </Button>
                  </div>
                  <div className='chapters-list' {...s}>
                    {!project.chapters.length && (
                      <p {...s}>{t('ind.chapterEmpty')}</p>
                    )}
                    {project.chapters.map((chapter) => (
                      <div
                        key={String(chapter.independent?.form.chapterId)}
                        data-chapter-id={chapter.independent?.form.chapterId}
                        className={`chapter-item ${chapter.id === activeId ? 'active' : ''}`}
                        {...s}
                      >
                        <Button
                          variant='ghost'
                          className='chapter-content'
                          onClick={() =>
                            useDemoStore.setState({
                              activeAgentRunId: chapter.id,
                            })
                          }
                          {...s}
                        >
                          <span className='chapter-number' {...s}>
                            {n(Number(chapter.independent?.form.chapter))}
                          </span>
                          <span className='chapter-title' {...s}>
                            {String(chapter.independent?.form.title ?? '')}
                          </span>
                        </Button>
                        <div className='chapter-actions' {...s}>
                          <Button
                            variant='ghost'
                            aria-label={t('ind.editChapter')}
                            onClick={() => openChapter(project, chapter)}
                            {...s}
                          >
                            ✎
                          </Button>
                          <Button
                            variant='ghost'
                            aria-label={t('ind.delete')}
                            onClick={() =>
                              setDeletion({
                                project,
                                chapterId: String(
                                  chapter.independent?.form.chapterId
                                ),
                              })
                            }
                            {...s}
                          >
                            ×
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
      <Dialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
        title={t(dialog === 'chapter' ? 'ind.newChapter' : 'ind.newProject')}
        footer={
          <>
            <Button variant='outline' onClick={() => setDialog(null)}>
              {t('ind.cancel')}
            </Button>
            <Button
              disabled={
                !name.trim() ||
                (dialog === 'chapter' &&
                  (!Number.isInteger(chapterNumber) || chapterNumber < 1))
              }
              onClick={save}
            >
              {t('ind.save')}
            </Button>
          </>
        }
      >
        <div
          className={dialog === 'chapter' ? 'zhangjie-modal' : 'xiangmu-modal'}
          {...scope(
            'manju-s2',
            dialog === 'chapter' ? 'TanChuang_ZhangJie' : 'TanChuang_XiangMu'
          )}
        >
          <label className='independent-field'>
            <span>
              {t(dialog === 'chapter' ? 'ind.chapterTitle' : 'ind.project')}
            </span>
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {dialog === 'chapter' ? (
            <label className='independent-field'>
              <span>{t('ind.chapter')}</span>
              <Input
                type='number'
                value={chapterNumber}
                min={1}
                step={1}
                onChange={(event) =>
                  setChapterNumber(event.target.valueAsNumber)
                }
              />
            </label>
          ) : (
            <>
              <label className='independent-field'>
                <span>{t('ind.projectDescription')}</span>
                <Textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <label className='independent-field'>
                <span>{t('ind.style')}</span>
                <Input
                  value={style}
                  onChange={(event) => setStyle(event.target.value)}
                />
              </label>
              <label className='independent-field'>
                <span>{t('ind.ratio')}</span>
                <select
                  value={ratio}
                  onChange={(event) => setRatio(event.target.value)}
                >
                  <option value='16:9'>16:9</option>
                  <option value='9:16'>9:16</option>
                </select>
              </label>
              <label className='independent-field'>
                <span>{t('ind.channelPolicy')}</span>
                <select
                  value={policy}
                  onChange={(event) => setPolicy(event.target.value)}
                >
                  {[
                    'smart_best',
                    'smart_success',
                    'smart_speed',
                    'smart_price',
                  ].map((value) => (
                    <option key={value} value={value}>
                      {t(independentKey(`ind.policy.${value}`))}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      </Dialog>
      <Dialog
        open={!!deletion}
        onOpenChange={(open) => {
          if (!open) setDeletion(null)
        }}
        title={t('ind.delete')}
        footer={
          <>
            <Button variant='outline' onClick={() => setDeletion(null)}>
              {t('ind.cancel')}
            </Button>
            <Button variant='destructive' onClick={remove}>
              {t('ind.delete')}
            </Button>
          </>
        }
      >
        <p>
          {t(deletion?.chapterId ? 'ind.chapterDelete' : 'ind.projectDelete')}
        </p>
      </Dialog>
    </aside>
  )
}
