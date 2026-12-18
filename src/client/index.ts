import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { PinnedList, type PinsApi, type PinsState, type SeatSnapshot, type StatusView } from './PinnedList.tsx'

export const inject = ['slots', 'sessions', 'uiWorkspace']

/**
 * The client services this plugin borrows. Declared locally so the build does not need to
 * dev-depend on the packages that own them; the host provides both at runtime.
 */
declare module '@deepseek-ai/cordis' {
  interface Context {
    sessions: {
      list: {
        getSnapshot(): unknown
        subscribe(listener: () => void): () => void
      }
    }
  }
}

const STORAGE_KEY = 'dsh-dynamic-pins:pins'
const MAX_PINS = 8

/** The subset of `uiSession.sessionStatus` read here. */
interface StatusTable {
  readonly running?: boolean
  readonly pendingInteraction?: { readonly kind: string }
  readonly completionUnread: boolean
  readonly completionFailed?: boolean
}

interface StatusSource {
  getSnapshot(): ReadonlyMap<string, StatusTable>
  subscribe(listener: () => void): () => void
}

interface StoredPins {
  ids?: unknown
  collapsed?: unknown
}

interface StoredState {
  ids: string[]
  collapsed: string[]
}

function readStored(): StoredState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return { ids: [], collapsed: [] }
    const parsed = JSON.parse(raw) as StoredPins
    const ids = Array.isArray(parsed.ids) ? parsed.ids.filter((id): id is string => typeof id === 'string') : []
    const collapsed = Array.isArray(parsed.collapsed)
      ? parsed.collapsed.filter((key): key is string => typeof key === 'string')
      : []
    return { ids, collapsed }
  } catch {
    // Corrupted or unavailable storage costs the shortcut history, never the block.
    return { ids: [], collapsed: [] }
  }
}

function writeStored(ids: readonly string[], collapsed: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ids, collapsed: [...collapsed] }))
  } catch {
    // Private mode: pins stay scoped to this session.
  }
}

export function apply(ctx: Context): void {
  const stored = readStored()
  const ids: string[] = stored.ids
  const collapsed = new Set<string>(stored.collapsed)
  let active: string | null = ids[0] ?? null
  const listeners = new Set<() => void>()

  let statusSource: StatusSource | null = null
  let statusMap: ReadonlyMap<string, StatusView> = new Map()

  const readStatus = (): ReadonlyMap<string, StatusView> => {
    const next = new Map<string, StatusView>()
    const table = statusSource?.getSnapshot()
    if (table === undefined) return next
    for (const [id, entry] of table) {
      const unread = entry.completionUnread ? (entry.completionFailed === true ? 'failed' : 'done') : undefined
      next.set(id, {
        running: entry.running === true,
        kind: entry.pendingInteraction?.kind,
        unread,
      })
    }
    return next
  }

  /**
   * One object per change. `useSyncExternalStore` compares snapshots by identity, so
   * building a fresh object inside getSnapshot would look like an endless change and
   * React would keep re-rendering instead of showing the list.
   */
  let state: PinsState = {
    ids: [...ids],
    active,
    snapshot: ctx.sessions.list.getSnapshot() as unknown as SeatSnapshot,
    status: statusMap,
    collapsed: new Set(collapsed),
  }

  const rebuild = (): void => {
    state = {
      ids: [...ids],
      active,
      snapshot: ctx.sessions.list.getSnapshot() as unknown as SeatSnapshot,
      status: statusMap,
      collapsed: new Set(collapsed),
    }
    for (const listener of listeners) listener()
  }

  const activate = (sessionId: string): void => {
    if (active === sessionId) return
    active = sessionId
    // Order belongs to the user: a Session seen for the first time is appended once and
    // never moved again, so the rows cannot reshuffle under the pointer while switching.
    if (!ids.includes(sessionId)) {
      if (ids.length >= MAX_PINS) {
        rebuild()
        return
      }
      ids.push(sessionId)
      writeStored(ids, collapsed)
    }
    rebuild()
  }

  const api: PinsApi = {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    open: (sessionId: string) => {
      try {
        // SessionTarget is the bare SessionId string; wrapping it in an object made the
        // controller resolve an unknown target and open a blank Session instead.
        ctx.uiWorkspace.openSession(sessionId as never)
      } catch (error) {
        console.warn('[dsh-dynamic-pins] could not open session', sessionId, error)
      }
    },
    syncActive: (sessionId: string | null) => {
      if (sessionId === null || sessionId === active) return
      activate(sessionId)
    },
    move: (from: number, to: number) => {
      if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return
      const [moved] = ids.splice(from, 1)
      ids.splice(to, 0, moved)
      writeStored(ids, collapsed)
      rebuild()
    },
    remove: (sessionId: string) => {
      const index = ids.indexOf(sessionId)
      if (index < 0) return
      ids.splice(index, 1)
      writeStored(ids, collapsed)
      rebuild()
    },
    toggleGroup: (workspaceKey: string) => {
      if (collapsed.has(workspaceKey)) collapsed.delete(workspaceKey)
      else collapsed.add(workspaceKey)
      writeStored(ids, collapsed)
      rebuild()
    },
  }

  ctx.effect(() => {
    const offSlot = ctx.slots.register(
      { name: 'shell.overlay', id: 'dsh-dynamic-pins:pinned', inject: () => ({ api }) } as never,
      PinnedList as never,
    ) as unknown as () => void

    const offSessions = ctx.sessions.list.subscribe(rebuild) as unknown as () => void

    // Status lives on uiSession as the separate `uiSession.sessionStatus` service. Reading
    // it requires injecting that exact name: reaching it through uiSession's proxy without
    // the injection makes Cordis reject the property read. Both are optional, so the list
    // still renders (without badges) when the status plugin is absent.
    const statusScope = ctx.inject(['uiSession', 'uiSession.sessionStatus'], (inner) => {
      const holder = inner as unknown as { uiSession: { sessionStatus?: StatusSource } }
      const source = holder.uiSession.sessionStatus
      if (source === undefined) return
      statusSource = source
      statusMap = readStatus()
      rebuild()
      const off = source.subscribe(() => {
        statusMap = readStatus()
        rebuild()
      })
      return () => {
        off()
        statusSource = null
        statusMap = new Map()
        rebuild()
      }
    }) as { dispose?: () => void } | undefined

    // Activations made anywhere else (the sidebar rows, quick search) must feed the
    // list too, so the service is wrapped while this plugin lives and restored after.
    // The app passes the bare SessionId; the object form is only a defensive fallback.
    const workspace = ctx.uiWorkspace as unknown as { openSession(target: unknown): unknown }
    const original = workspace.openSession
    workspace.openSession = (target) => {
      const id =
        typeof target === 'string' ? target : (target as { sessionId?: unknown } | null)?.sessionId
      if (typeof id === 'string') activate(id)
      return original.call(workspace, target)
    }

    return () => {
      workspace.openSession = original
      statusScope?.dispose?.()
      offSessions()
      offSlot()
      listeners.clear()
    }
  })
}
