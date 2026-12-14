// The Dashboard Widget: Slick's card on the G2's built-in Dashboard (Even App
// 2.5.0+, SDK 0.0.16+). It is declarative. The Even App on the phone fetches
// GET <PUBLIC_URL>/api/widget?token=… at most once a minute and draws the text
// into a fixed layout (no gestures). The text comes from an app's `widget(ctx)`
// hook: the home app's if it has one, otherwise the first app that does.
//
// widget/manifest.json and widget/layout.json are generated here (they carry
// PUBLIC_URL, so they are never committed): served live under /app/widget/ for
// the Even Hub "Widget preview" QR, and written into client/dist by `npm run pack`.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WidgetContent } from '../shared/app.ts'
import { PUBLIC_URL } from './config.ts'
import { log } from './log.ts'
import type { Shell } from './shell.ts'

/** How often the phone refreshes the widget, in seconds (the Even App clamps it to ≥ 60). */
export const WIDGET_INTERVAL = 60
/** Refreshed text is capped at 512 UTF-8 bytes per container; keep a little room. */
const MAX_BYTES = 500
/** The Even App stores the token under this key (client/src/main.ts KEY_TOKEN). */
const TOKEN_KEY = 'omni.token'

// Card 352×288, Expanded 576×288. One font (size 20, line height 28), so
// heights are multiples of 28. Initial `content` is limited to 32 bytes.
const LINES = 10
const text = (id: number, name: string, x: number, width: number, content = '') =>
  ({ containerID: id, containerName: name, xPosition: x, yPosition: 4, width, height: LINES * 28, content })

export function widgetLayout(): Record<string, unknown> {
  return {
    card: { containerTotalNum: 1, textObject: [text(1, 'card', 8, 336, 'Slick')], imageObject: [] },
    expanded: {
      containerTotalNum: 2,
      textObject: [text(1, 'left', 8, 264, 'Slick'), text(2, 'right', 296, 272)],
      imageObject: [],
    },
  }
}

export function widgetManifest(): Record<string, unknown> {
  const endpoint = `${PUBLIC_URL}/api/widget`
  return {
    layout: 'layout.json',
    config: {
      token: { type: 'string', source: { localStorage: TOKEN_KEY }, required: true },
    },
    // interval.seconds / data.request.url are the legacy spellings the Hub's
    // upload check still wants alongside data.interval / data.endpoint.
    interval: { seconds: WIDGET_INTERVAL },
    data: {
      interval: WIDGET_INTERVAL,
      endpoint,
      request: { method: 'GET', url: endpoint, query: { token: { from: 'config.token' } } },
      responseMap: { card: '$.card', left: '$.left', right: '$.right' },
    },
    defaultData: {
      config: { token: 'preview' },   // must satisfy the setting; never sent (only real settings are)
      response: {
        card: 'Slick\nOpen Slick once on the phone to connect.',
        left: 'Slick',
        right: 'Open Slick once on the phone to connect.',
      },
    },
    bindings: {
      card: { from: 'data.card' },
      left: { from: 'data.left' },
      right: { from: 'data.right' },
    },
  }
}

/** Write widget/manifest.json + layout.json into a built client directory. */
export function writeWidgetFiles(dist: string): string {
  const dir = join(dist, 'widget')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(widgetManifest(), null, 2) + '\n')
  writeFileSync(join(dir, 'layout.json'), JSON.stringify(widgetLayout(), null, 2) + '\n')
  return dir
}

/** Cut to at most `max` UTF-8 bytes on a character boundary (ending in … if cut). */
export function clipBytes(s: string, max = MAX_BYTES): string {
  if (Buffer.byteLength(s) <= max) return s
  let out = ''
  for (const ch of s) {
    if (Buffer.byteLength(out + ch + '…') > max) break
    out += ch
  }
  return out.replace(/\s+$/, '') + '…'
}

/** The JSON the phone fetches: { card, left, right, updated }. */
export async function widgetData(shell: Shell): Promise<Record<string, string | number>> {
  const apps = shell.registry.list()
  const home = shell.registry.get(shell.config.home)
  const src = (home && typeof home.mod?.widget === 'function' ? home : null)
    ?? apps.find((a) => typeof a.mod?.widget === 'function' && a.ctx)
  let c: WidgetContent | null = null
  if (src?.ctx) {
    try { c = (await (shell.safe(src, 'widget') as WidgetContent | Promise<WidgetContent> | undefined)) ?? null }
    catch (err) { log('warn', `app ${src.id} widget: ${(err as Error).message}`) }
  }
  if (!c) {
    // No app has a widget hook: fall back to the home app's launcher preview.
    let body = ''
    if (home?.mod?.preview && home.ctx) { try { body = String(home.mod.preview.call(home.mod, home.ctx) ?? '') } catch {} }
    c = { card: [home?.title ?? 'Slick', body].filter(Boolean).join('\n') }
  }
  const card = String(c.card ?? '')
  return {
    card: clipBytes(card),
    left: clipBytes(String(c.left ?? card)),
    right: clipBytes(String(c.right ?? '')),
    updated: Date.now(),
  }
}
