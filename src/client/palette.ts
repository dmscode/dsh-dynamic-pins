/**
 * Workspace colors, one per folder.
 *
 * Every entry carries three values that must stay in one family: the pastel fill
 * used by the tag and by the active outline, a deeper line for hover states, and a
 * dark ink for text on that fill (each ink keeps a WCAG AA contrast ratio).
 */
const PALETTE: readonly (readonly [fill: string, line: string, ink: string])[] = [
  ['#ded1f7', '#b49ceb', '#3f3260'], // 紫
  ['#f8cfe9', '#e79ecb', '#5c2f49'], // 粉
  ['#f9cbc5', '#e7958a', '#5e2f28'], // 红
  ['#cfe8d8', '#8fc4a6', '#2f4f42'], // 绿
  ['#cfe2f7', '#93b8e0', '#2c4260'], // 蓝
  ['#f7e6c4', '#e0c28d', '#553f22'], // 杏
  ['#e3d8f7', '#bda6e6', '#42355e'], // 藕
  ['#d8ecef', '#9cc4cb', '#2b4a50'], // 青
]

/** Stable 32-bit FNV-1a hash: the same folder always lands on the same color. */
function hash(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function colorFor(key: string): { fill: string; line: string; ink: string } {
  const [fill, line, ink] = PALETTE[hash(key) % PALETTE.length]
  return { fill, line, ink }
}

export const PALETTE_SIZE = PALETTE.length

/**
 * Color by position instead of by hash. Hashing gave two different workspaces the same
 * entry often enough to look broken, so callers assign one slot per distinct workspace.
 */
export function colorAt(index: number): { fill: string; line: string; ink: string } {
  const [fill, line, ink] = PALETTE[((index % PALETTE_SIZE) + PALETTE_SIZE) % PALETTE_SIZE]
  return { fill, line, ink }
}

/**
 * First user-visible character of a title. Grapheme segmentation keeps a combined
 * emoji (or a flag) intact instead of slicing a surrogate pair in half.
 */
export function initialOf(title: string): string {
  const trimmed = title.trim()
  if (trimmed === '') return '?'

  const Segmenter = (Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: string }) => { segment(input: string): Iterable<{ segment: string }> } }).Segmenter
  if (Segmenter !== undefined) {
    for (const part of new Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed)) {
      return part.segment.toUpperCase()
    }
  }
  return [...trimmed][0].toUpperCase()
}

/** Folder name shown in the preview card; falls back to the whole path. */
export function folderOf(cwd: string | undefined): string {
  if (cwd === undefined || cwd === '') return ''
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  return parts.length === 0 ? cwd : parts[parts.length - 1]
}
