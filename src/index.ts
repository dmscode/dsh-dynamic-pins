import type { Context } from '@deepseek-ai/cordis'

export const name = 'dsh-dynamic-pins'

/**
 * Host half is intentionally empty: everything happens in the browser bundle.
 * The loader still requires a Node entry for the inserted plugin.
 */
export function apply(_ctx: Context): void {}

export const inject: string[] = []
