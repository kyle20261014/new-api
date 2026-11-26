import type { MessageMeta } from '../types'

export function usedSkillNames(meta: MessageMeta): string[] {
  const names = new Map(
    (meta.snapshot?.skills ?? []).map((skill) => [skill.id, skill.name])
  )
  return meta.skillIds
    .map((id) => names.get(id))
    .filter((name): name is string => Boolean(name))
}
