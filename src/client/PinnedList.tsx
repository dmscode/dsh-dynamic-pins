import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { colorAt, folderOf, initialOf } from './palette.ts'
import css from './pinnedList.module.css'

export interface SeatSession {
  id: string
  title?: string
  displayTitle?: string
  cwd?: string
  origin?: string
}

export interface SeatSnapshot {
  ids: readonly string[]
  byId: Readonly<Record<string, SeatSession>>
}

/** The subset of `uiSession.sessionStatus` the list draws. */
export interface StatusView {
  readonly running?: boolean
  readonly kind?: string
  readonly unread?: 'done' | 'failed'
}

export interface PinsState {
  /** User-owned order: new ids are appended once and never moved automatically. */
  ids: readonly string[]
  active: string | null
  snapshot: SeatSnapshot
  status: ReadonlyMap<string, StatusView>
  /** Workspaces folded by the user, keyed like `workspaceKeyOf`. */
  collapsed: ReadonlySet<string>
}

export interface PinsApi {
  get(): PinsState
  subscribe(listener: () => void): () => void
  open(sessionId: string): void
  /** Feed the Session the app currently shows; unknown and repeated ids are ignored. */
  syncActive(sessionId: string | null): void
  /** Reorder by indices, for the drag gesture. */
  move(from: number, to: number): void
  /** Drop the pin. */
  remove(sessionId: string): void
  /** Fold or unfold one workspace. */
  toggleGroup(workspaceKey: string): void
}

const SLOT_NAME = 'sidebar.workspaces'
const ROW_PREFIX = 'session:'

function elementsInBody(): HTMLElement[] {
  return Array.from(document.body.getElementsByTagName('*')).filter(
    (element): element is HTMLElement => element instanceof HTMLElement,
  )
}

/**
 * The browsing region, found without reading any label: DSH marks its slot hosts
 * with an attribute carrying the slot name, so the region is addressable by name
 * of the slot rather than by the wording of the heading.
 */
function sectionBySlotAttribute(): HTMLElement | null {
  for (const element of elementsInBody()) {
    for (const attribute of element.attributes) {
      const value = attribute.value
      if (value.length >= SLOT_NAME.length && value.length <= 120 && value === SLOT_NAME) return element
    }
  }
  return null
}

/** Structural fallback: the widest left-column box that holds several buttons. */
function sectionByShape(): HTMLElement | null {
  const limit = window.innerWidth / 2
  let best: HTMLElement | null = null

  for (const element of elementsInBody()) {
    const rect = element.getBoundingClientRect()
    if (rect.left > 40 || rect.width < 170 || rect.width > 420 || rect.height < 120) continue
    if (rect.left + rect.width > limit) continue
    if (element.querySelectorAll('button').length < 3) continue
    // Prefer the innermost match: it is the region, not the column wrapping it.
    best = element
  }
  return best
}

function regionOf(): HTMLElement | null {
  return sectionBySlotAttribute() ?? sectionByShape()
}

/**
 * The header row: unwrap single-child chains, then take the first short block — the
 * heading strip is the only short block above the Session rows.
 */
function headerRowOf(region: HTMLElement): HTMLElement | null {
  let node = region
  while (node.childElementCount === 1) {
    const child = node.firstElementChild
    if (!(child instanceof HTMLElement)) break
    // A single long child means the region is wrapped; a single short child is the row.
    const rect = child.getBoundingClientRect()
    if (rect.height > 60) node = child
    else break
  }
  for (const child of Array.from(node.children)) {
    if (!(child instanceof HTMLElement)) continue
    const rect = child.getBoundingClientRect()
    if (rect.height > 0 && rect.height <= 44) return child
  }
  return null
}

/**
 * The Session the app is showing right now. Sidebar rows publish it on the tree item
 * (`data-row-key="session:<id>"` + `aria-selected`), which is state, not wording, so
 * a blank conversation simply has no selected row.
 */
function selectedSessionInDom(): string | null {
  for (const element of document.querySelectorAll<HTMLElement>(`[data-row-key^="${ROW_PREFIX}"][aria-selected="true"]`)) {
    const key = element.dataset.rowKey ?? ''
    if (key.startsWith(ROW_PREFIX)) return key.slice(ROW_PREFIX.length)
  }
  return null
}

/**
 * A real element in the sidebar's flow, so the region grows by the block's own
 * height instead of being covered. React owns the surrounding tree and may drop
 * foreign children while re-rendering, so a MutationObserver re-inserts it — no
 * polling, and nothing is measured or forced.
 */
function useFlowHost(api: PinsApi): { host: HTMLElement | null; anchor: string | null } {
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [anchor, setAnchor] = useState<string | null>(null)
  const lastAnchor = useRef<string | null>(null)

  useEffect(() => {
    const element = document.createElement('div')
    element.dataset.dshPinnedHost = ''
    element.className = css.host
    setHost(element)

    let frame = 0
    const place = (): void => {
      frame = 0
      api.syncActive(selectedSessionInDom())

      const region = regionOf()
      const row = region === null ? null : headerRowOf(region)
      if (row === null) {
        element.remove()
        setAnchor(null)
        return
      }

      const name = row.dataset.slot ?? 'shape'
      setAnchor(name)
      // One line in DevTools is the only way to tell "found the wrong box" apart
      // from "found nothing" without another round of guessing.
      if (lastAnchor.current !== name) {
        lastAnchor.current = name
        console.info('[dsh-dynamic-pins] anchor', name, row.tagName, row.className)
      }
      const container = row.parentElement
      if (container === null) return
      if (element.parentElement === container && element.previousElementSibling === row) return
      container.insertBefore(element, row.nextSibling)
    }
    let settle = 0
    const schedule = (): void => {
      // Coalesce mutation bursts: the region rebuilds many nodes at once and a full
      // attribute scan per record would be wasted work.
      window.clearTimeout(settle)
      settle = window.setTimeout(() => {
        if (frame !== 0) return
        frame = requestAnimationFrame(place)
      }, 80)
    }

    schedule()
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true })

    return () => {
      observer.disconnect()
      window.clearTimeout(settle)
      if (frame !== 0) cancelAnimationFrame(frame)
      element.remove()
      setHost(null)
      setAnchor(null)
    }
  }, [api])

  return { host, anchor }
}

function titleOf(session: SeatSession): string {
  return session.displayTitle ?? session.title ?? session.id
}

/** Glyph and tone per state; the slot keeps its width either way. */
const STATUS_TONES = {
  ask: { glyph: '?', color: '#c08a12', hint: '等待回答' },
  approve: { glyph: '!', color: '#8b5cf6', hint: '等待批准' },
  plan: { glyph: '☰', color: '#0e8a8a', hint: '等待确认计划' },
  busy: { glyph: '●', color: '#3b71c8', hint: '工作中' },
  failed: { glyph: '✕', color: '#d14343', hint: '上次运行出错' },
  done: { glyph: '✓', color: '#2f8f5b', hint: '已完成，未查看' },
} as const

type StatusTone = keyof typeof STATUS_TONES

/** Most urgent first: the workspace header shows the states it must not hide. */
const TONE_ORDER: readonly StatusTone[] = ['ask', 'approve', 'plan', 'busy', 'failed', 'done']

function toneOf(status: StatusView | undefined): StatusTone | null {
  if (status === undefined) return null
  // A pending request outranks `running`: answering it is what the app waits for.
  if (status.kind === 'question') return 'ask'
  if (status.kind === 'approval') return 'approve'
  if (status.kind === 'plan-review') return 'plan'
  if (status.running === true) return 'busy'
  if (status.unread === 'failed') return 'failed'
  if (status.unread === 'done') return 'done'
  return null
}

/** A Session belongs to one workspace: its folder, or its origin when no folder is known. */
function workspaceKeyOf(session: SeatSession): string {
  return session.cwd ?? session.origin ?? session.id
}

interface Group {
  key: string
  folder: string
  slot: number
  members: SeatSession[]
}

/** Members stay in pinned order, and a workspace owns one contiguous run. */
function groupRows(rows: readonly SeatSession[]): Group[] {
  const groups: Group[] = []
  const byKey = new Map<string, Group>()
  for (const session of rows) {
    const key = workspaceKeyOf(session)
    let group = byKey.get(key)
    if (group === undefined) {
      group = { key, folder: folderOf(session.cwd), slot: groups.length, members: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.members.push(session)
  }
  return groups
}

/** Headers carry the folded states, so a collapsed workspace still shows what matters. */
function headerTones(members: readonly SeatSession[], status: ReadonlyMap<string, StatusView>): StatusTone[] {
  const seen = new Set<StatusTone>()
  for (const member of members) {
    const tone = toneOf(status.get(member.id))
    if (tone !== null) seen.add(tone)
  }
  return TONE_ORDER.filter(tone => seen.has(tone))
}

export function PinnedList({ api }: { api: PinsApi }): ReactNode {
  const state = useSyncExternalStore(api.subscribe, api.get, api.get)
  const { host, anchor } = useFlowHost(api)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)

  const rows = state.ids
    .map(id => state.snapshot.byId[id])
    .filter((session): session is SeatSession => session !== undefined)
  const groups = groupRows(rows)

  // Nothing to show means nothing to reserve: an empty block must occupy no space.
  if (host === null || groups.length === 0) return null

  const memberRow = (session: SeatSession, group: Group): ReactNode => {
    const color = colorAt(group.slot)
    const tone = toneOf(state.status.get(session.id))
    const badge = tone === null ? null : STATUS_TONES[tone]
    const flat = state.ids.indexOf(session.id)
    return (
      <button
        key={session.id}
        type="button"
        className={css.row}
        data-active={session.id === state.active || undefined}
        data-dragging={flat === dragFrom || undefined}
        data-drag-over={flat === dragOver && flat !== dragFrom ? 'after' : undefined}
        draggable
        style={{ '--row-fill': color.fill, '--row-line': color.line, '--row-ink': color.ink } as CSSProperties}
        title={`${titleOf(session)}${group.folder === '' ? '' : `\n${group.folder}`}`}
        onClick={() => api.open(session.id)}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', session.id)
          setDragFrom(flat)
        }}
        onDragOver={(event) => {
          // A drag stays inside its workspace: crossing groups would silently move the
          // Session to another workspace instead of reordering it.
          if (dragFrom === null || !group.members.some(member => state.ids.indexOf(member.id) === dragFrom)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          setDragOver(flat)
        }}
        onDrop={(event) => {
          event.preventDefault()
          if (dragFrom !== null) api.move(dragFrom, flat)
          setDragFrom(null)
          setDragOver(null)
        }}
        onDragEnd={() => {
          setDragFrom(null)
          setDragOver(null)
        }}
      >
        <span
          className={css.tag}
          role="button"
          tabIndex={-1}
          title={`${group.folder === '' ? initialOf(titleOf(group.members[0])) : group.folder}：折叠该工作区`}
          onClick={(event) => {
            // The tag folds the workspace; the row itself opens the Session.
            event.stopPropagation()
            api.toggleGroup(group.key)
          }}
        >
          {badge === null ? null : (
            <span
              className={css.glyph}
              data-tone={tone ?? undefined}
              style={{ '--tone': badge.color } as CSSProperties}
              aria-label={badge.hint}
            >
              {badge.glyph}
            </span>
          )}
          <span className={css.tagText}>{group.folder === '' ? initialOf(titleOf(session)) : group.folder}</span>
        </span>
        <span className={css.label}>{titleOf(session)}</span>
        <span
          className={css.close}
          role="button"
          tabIndex={-1}
          aria-label={`移出列表：${titleOf(session)}`}
          title="移出列表"
          onClick={(event) => {
            // The row itself opens the Session, so the close must not bubble.
            event.stopPropagation()
            api.remove(session.id)
          }}
        >
          ✕
        </span>
      </button>
    )
  }

  const block = (
    <div className={css.panel} data-anchor={anchor ?? 'none'}>
      {groups.map(group => {
        const color = colorAt(group.slot)
        const collapsed = state.collapsed.has(group.key)
        const tones = headerTones(group.members, state.status)
        const label = group.folder === '' ? initialOf(titleOf(group.members[0])) : group.folder
        // The header exists only while folded: expanded groups read as a plain run of rows
        // carrying their own tags, so no extra line is spent on a workspace title.
        if (!collapsed) {
          return (
            <div key={group.key} className={css.group}>
              {group.members.map(session => memberRow(session, group))}
            </div>
          )
        }
        // Folded: the workspace is one row, and the Session the app shows stays beside it.
        const revealed = group.members.filter(member => member.id === state.active)
        return (
          <div key={group.key} className={css.group}>
            <button
              type="button"
              className={css.header}
              style={{ '--row-fill': color.fill, '--row-ink': color.ink } as CSSProperties}
              title={`${label}（${group.members.length} 个对话）：展开`}
              onClick={() => api.toggleGroup(group.key)}
            >
              {tones.length === 0 ? null : (
                <span className={css.headerGlyphs}>
                  {tones.slice(0, 3).map(tone => (
                    <span
                      key={tone}
                      className={css.glyph}
                      data-tone={tone}
                      style={{ '--tone': STATUS_TONES[tone].color } as CSSProperties}
                      aria-label={STATUS_TONES[tone].hint}
                    >
                      {STATUS_TONES[tone].glyph}
                    </span>
                  ))}
                </span>
              )}
              <span className={css.headerLabel}>{label}</span>
              <span className={css.count}>{group.members.length}</span>
              <span className={css.chevron}>▸</span>
            </button>
            {revealed.map(session => memberRow(session, group))}
          </div>
        )
      })}
    </div>
  )

  return createPortal(block, host)
}
