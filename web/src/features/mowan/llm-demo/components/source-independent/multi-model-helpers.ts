import type {
  IndependentOutput,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'

export type MultiModelStatus = 'pending' | 'completed' | 'error'

export function multiModelSkillIds(value: unknown): string[] {
  if (typeof value !== 'string') return []
  try {
    const ids: unknown = JSON.parse(value)
    if (!Array.isArray(ids)) return []
    return [
      ...new Set(
        ids.filter(
          (id): id is string => typeof id === 'string' && id.length > 0
        )
      ),
    ].slice(0, 30)
  } catch {
    return []
  }
}

/** Family-wide Source toolbar snapshot; never a matrix of per-model settings. */
export function multiModelContext(state: SourceIndependentSnapshot): {
  roleId: string
  skillIds: string[]
  channelId: string
} {
  return {
    roleId:
      typeof state.form.multiRole === 'string' ? state.form.multiRole : '',
    skillIds: multiModelSkillIds(state.form.multiSkills),
    channelId:
      typeof state.form.multiChannel === 'string'
        ? state.form.multiChannel
        : 'smart_best',
  }
}

export function multiModelAnswer(
  state: SourceIndependentSnapshot,
  modelId: string
): IndependentOutput | undefined {
  return state.outputs.find(
    (output) => output.id !== 'summary' && output.modelId === modelId
  )
}

export function multiModelStatus(
  output: IndependentOutput | undefined,
  runStatus?: 'pending' | 'complete' | 'error'
): MultiModelStatus {
  if (output?.text) return 'completed'
  if (runStatus === 'error') return 'error'
  if (runStatus === 'pending') return 'pending'
  return 'error'
}
