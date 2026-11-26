import source from '../../data/source-independent-source.json'

const SCOPES: Record<string, Record<string, string>> = Object.fromEntries(
  Object.entries(source).map(([id, entry]) => [id, entry.scopes])
)
export function independentScope(
  id: string,
  component: string
): Record<string, string> {
  const scope = SCOPES[id]?.[component]
  return scope ? { [scope]: '' } : {}
}
