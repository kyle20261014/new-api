import { parseLrc, roundTime } from './source-independent-state'

const MUSIC_ASSET_ROOT = '/llm-demo/source/music'
export const MUSIC_HERO_ASSETS = {
  background: `${MUSIC_ASSET_ROOT}/hero_bg.webp`,
  person: `${MUSIC_ASSET_ROOT}/hero_ren.webp`,
  record: `${MUSIC_ASSET_ROOT}/changpian.webp`,
  cards: [
    `${MUSIC_ASSET_ROOT}/ka_1.webp`,
    `${MUSIC_ASSET_ROOT}/ka_2.webp`,
    `${MUSIC_ASSET_ROOT}/ka_3.webp`,
  ],
  capabilities: [
    `${MUSIC_ASSET_ROOT}/bg_jiexi.webp`,
    `${MUSIC_ASSET_ROOT}/bg_fenjing.webp`,
    `${MUSIC_ASSET_ROOT}/bg_chengpian.webp`,
  ],
  empty: `${MUSIC_ASSET_ROOT}/kong_zuopin.webp`,
} as const

// Source XinJianTanChuang's public LRC normalizer: metadata is discarded,
// repeated timestamps become individual lines; fewer than three timed lines become plain lyrics.
export function normalizeMusicLyrics(text: string): string {
  const timed: Array<{ time: number; tag: string; text: string }> = [],
    plain: string[] = []
  const stamp = /\[(\d{1,3}):(\d{2}(?:[.:]\d{1,3})?)\]/g
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const matches = [...line.matchAll(stamp)]
    if (!matches.length) {
      if (!/^\[[a-zA-Z]+:.*\]$/.test(line)) plain.push(line)
      continue
    }
    const body = line.replace(stamp, '').trim()
    if (!body) continue
    for (const match of matches) {
      const seconds = Number(match[2].replace(':', '.'))
      if (seconds >= 60) continue
      timed.push({
        time: Number(match[1]) * 60 + seconds,
        tag: `[${match[1]}:${match[2].replace(':', '.')}]`,
        text: body,
      })
    }
  }
  return timed.length < 3
    ? [...plain, ...timed.map((line) => line.text)].join('\n')
    : timed
        .sort((a, b) => a.time - b.time)
        .map((line) => `${line.tag} ${line.text}`)
        .join('\n')
}
export function musicShotDraft(
  lyrics: string,
  duration: number,
  rhythm: string
): Array<{ text: string; start: number; end: number }> {
  if (!Number.isFinite(duration) || duration <= 0) return []
  const timed = parseLrc(lyrics),
    plain = lyrics
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  const spans: Record<string, number> = { slow: 8, medium: 5.5, fast: 4 }
  const span = spans[rhythm] ?? 5.5
  const lines = timed.length
    ? timed
    : plain.map((text, index) => ({
        text,
        time: (index * duration) / Math.max(1, plain.length),
      }))
  const last = Math.floor(duration * 10) / 10
  return lines.flatMap((line, index) => {
    const start = Math.min(
      last,
      roundTime(Math.max(0, Math.min(duration, line.time)))
    )
    const next = lines[index + 1]?.time ?? duration
    const end = Math.min(
      last,
      roundTime(
        Math.min(duration, Math.max(start, Math.min(next, start + span)))
      )
    )
    return end > start
      ? [{ text: [...line.text].slice(0, 300).join(''), start, end }]
      : []
  })
}
export function validMusicShot(
  start: unknown,
  end: unknown,
  duration: number
): boolean {
  const a = Number(start),
    b = Number(end)
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    duration > 0 &&
    a >= 0 &&
    b > a &&
    b <= duration
  )
}
