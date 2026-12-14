// Built-in Settings screen: rebind shell gestures from the glasses.
// List-driven: tap selects, double-tap goes back one level, double-tap at
// the top level closes Settings. Registered by the shell as a hidden app.
import type { OmniApp } from '../shared/app.ts'
import { ACTION_CHOICES, AUTO_OFF_CHOICES, GESTURE_CHOICES, TILT_CHOICES, WAKE_CHOICES, autoOffLabel, type Action, type DisplayConfig, type OmniConfig } from '../shared/config.ts'

type Scope = keyof OmniConfig['gestures']
const SCOPES: { id: Scope; label: string; hint: string }[] = [
  { id: 'root', label: 'Home screen gestures', hint: 'on the home list / blank screen' },
  { id: 'global', label: 'Global gestures', hint: 'everywhere, before apps' },
  { id: 'app', label: 'In-app defaults', hint: 'when an app ignores the gesture' },
]

/** What the shell hands the settings app. */
export interface SettingsHost {
  config(): OmniConfig
  setBinding(scope: Scope, gesture: string, action: Action | null): void
  setMenu(patch: Partial<OmniConfig['menu']>): void
  /** put every gesture scope back to the defaults (the Even Hub store standard) */
  resetGestures(): void
  /** apps shown first on the home screen, in order */
  pinned(): string[]
  setPinned(ids: string[]): void
  apps(): { id: string; title: string; group: string; settings?: boolean }[]
  /** open an app with its settings screens showing (double-tap there goes back into the app) */
  openAppSettings(id: string): void
  /** the launcher's apps, in the order the glasses show them */
  launcher(): { id: string; title: string; group: string }[]
  /** title of the home app (always first, not reorderable), if any */
  homeTitle(): string | null
  /** change the Slick-wide display auto-off / wake settings */
  setDisplay(patch: Partial<DisplayConfig>): void
  /** the current display settings */
  display(): DisplayConfig
  /** leave Settings and turn the display off now (to try the wake) */
  displayOffNow(): void
  close(): void
}

interface Mem { level: 'display' | 'app-settings' | 'scopes' | 'bindings' | 'gesture' | 'action' | 'app' | 'menu-apps' | 'pins' | 'pin' | 'pin-add'; scope: Scope; gesture: string; pin: number }

const MENU_APPS: { value: OmniConfig['menu']['apps']; label: string }[] = [
  { value: 'none', label: 'none (just the app\'s own items + Home)' },
  { value: 'folder', label: 'apps in the same folder' },
  { value: 'all', label: 'all apps (up to the 10-item limit)' },
]

export function makeSettingsApp(host: SettingsHost): OmniApp<{}, Mem> {
  const back = (m: Mem): boolean => {
    if (m.level === 'scopes') { host.close(); return true }
    m.level = m.level === 'app' ? 'action'
      : m.level === 'action' || m.level === 'gesture' ? 'bindings'
      : m.level === 'pin' || m.level === 'pin-add' ? 'pins'
      : 'scopes'
    return true
  }
  return {
    title: 'Settings',
    hidden: true,
    init(ctx) { ctx.mem.level = 'scopes'; ctx.mem.scope = 'root'; ctx.mem.gesture = ''; ctx.mem.pin = 0 },
    onOpen(ctx) { ctx.mem.level = 'scopes' },

    render(ctx) {
      const m = ctx.mem
      const cfg = host.config()
      const header = (t: string) => ({ type: 'text' as const, name: 'header', x: 0, y: 0, w: 576, h: 36, padding: 4, textColor: 2, text: t })
      const list = (items: string[]) => ({ type: 'list' as const, name: 'list', x: 0, y: 36, w: 576, h: 252, items, capture: true })
      switch (m.level) {
        case 'scopes':
          return { containers: [header('Settings  ·  tap: open  ·  double-tap: close'), list([
            '← Close settings',
            'App settings  ›  (Weather, Calendar, …)',
            `Display auto-off:  ${autoOffLabel(cfg.display.autoOff)}${cfg.display.autoOff ? `  ·  wake ${WAKE_CHOICES.find((w) => w.value === cfg.display.wake)?.label.split(' (')[0]}` : ''}  ›`,
            ...SCOPES.map((s) => `${s.label}  (${s.hint})`),
            `Menu shows other apps:  ${MENU_APPS.find((o) => o.value === cfg.menu.apps)?.label.split(' (')[0]}`,
            `Menu shows Settings item:  ${cfg.menu.settings ? 'yes' : 'no'}`,
            `App order on the home list:  ${host.pinned().length ? `${host.pinned().length} placed` : 'default'}  (also on the phone)`,
            'Reset gestures to the standard (double-tap = exit dialog)',
          ])] }
        case 'display': {
          const d = cfg.display
          return { containers: [header('Display (all of Slick)  ·  tap a row to change  ·  double-tap: back'), list([
            `Turn display off after:  ${autoOffLabel(d.autoOff)}  (no gestures)`,
            `Wake when:  ${WAKE_CHOICES.find((w) => w.value === d.wake)?.label}`,
            `Head tilt needed:  ${d.tilt}°`,
            `Invert up/down:  ${d.invert ? 'yes' : 'no'}`,
            'Turn display off now (to try it)',
          ])] }
        }
        case 'app-settings':
          return { containers: [header('App settings  ·  tap an app  ·  double-tap: back'), list(host.apps().filter((a) => a.settings).map((a) => a.title))] }
        case 'menu-apps':
          return { containers: [header('Which other apps appear in an app\'s tap-and-hold menu?'), list(MENU_APPS.map((o) => `${o.value === cfg.menu.apps ? '● ' : '○ '}${o.label}`))] }
        case 'bindings': {
          const b = cfg.gestures[m.scope]
          const rows = Object.entries(b).map(([g, a]) => `${g}  →  ${a}`)
          return { containers: [header(`${SCOPES.find((s) => s.id === m.scope)?.label}  ·  double-tap: back`), list([...rows, '+ add a gesture'])] }
        }
        case 'gesture':
          return { containers: [header('Which gesture?  (sequences within 1.5 s)'), list(GESTURE_CHOICES)] }
        case 'action':
          return { containers: [header(`${m.scope}: "${m.gesture}" does…`), list(ACTION_CHOICES.map((a) => a.label))] }
        case 'app':
          return { containers: [header(`"${m.gesture}" opens which app?`), list(host.apps().map((a) => (a.group ? `${a.group} / ` : '') + a.title))] }
        case 'pins': {
          const titles = host.apps()
          const rows = host.pinned().map((id, i) => `${i + 1}. ${titles.find((a) => a.id === id)?.title ?? id}`)
          return { containers: [header('App order  ·  tap one to move it  ·  double-tap: back'), list([...rows, '+ place another app…'])] }
        }
        case 'pin': {
          const id = host.pinned()[m.pin]
          const title = host.apps().find((a) => a.id === id)?.title ?? id
          return { containers: [header(`${title}  ·  double-tap: back`), list(['Move up', 'Move down', 'Remove from the order'])] }
        }
        case 'pin-add':
          return { containers: [header('Place which app?  ·  double-tap: back'), list(host.apps().filter((a) => !host.pinned().includes(a.id)).map((a) => (a.group ? `${a.group} / ` : '') + a.title))] }
      }
    },

    // Phone page: display auto-off and the app-order editor (phone Apps tab → "Settings · app order").
    phone() { return ORDER_PAGE(host.homeTitle()) },

    http(_ctx, req) {
      if (req.path === '/display') {
        if (req.method === 'POST') {
          const b = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<DisplayConfig>
          const patch: Partial<DisplayConfig> = {}
          if (typeof b.autoOff === 'number' && AUTO_OFF_CHOICES.includes(b.autoOff)) patch.autoOff = b.autoOff
          if (WAKE_CHOICES.some((w) => w.value === b.wake)) patch.wake = b.wake
          if (typeof b.tilt === 'number' && TILT_CHOICES.includes(b.tilt)) patch.tilt = b.tilt
          if (typeof b.invert === 'boolean') patch.invert = b.invert
          host.setDisplay(patch)
        }
        return { json: { display: host.display(), choices: { autoOff: AUTO_OFF_CHOICES.map((v) => ({ value: v, label: autoOffLabel(v) })), wake: WAKE_CHOICES, tilt: TILT_CHOICES } } }
      }
      if (req.path !== '/order') return undefined
      if (req.method === 'POST') {
        const body = req.body as { ids?: unknown } | null
        const known = new Set(host.apps().map((a) => a.id))
        const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === 'string' && known.has(x)) : null
        if (!ids) return { status: 400, json: { error: 'ids: string[] required' } }
        host.setPinned([...new Set(ids)])
      }
      return { json: { home: host.homeTitle(), apps: host.launcher() } }
    },

    onEvent(ctx, ev) {
      const m = ctx.mem
      if (ev.type === 'double') return back(m)
      if (ev.type !== 'select') return
      const cfg = host.config()
      switch (m.level) {
        case 'scopes': {
          if (ev.index === 1) { m.level = 'app-settings'; break }
          if (ev.index === 2) { m.level = 'display'; break }
          const i = ev.index - 3   // row 0 = close, row 1 = app settings, row 2 = display
          if (i < 0) return back(m)
          if (i < SCOPES.length) { m.scope = SCOPES[i].id; m.level = 'bindings' }
          else if (i === SCOPES.length) m.level = 'menu-apps'
          else if (i === SCOPES.length + 1) host.setMenu({ settings: !cfg.menu.settings })
          else if (i === SCOPES.length + 2) m.level = 'pins'
          else host.resetGestures()
          break
        }
        case 'pins': {
          const pins = host.pinned()
          if (ev.index < pins.length) { m.pin = ev.index; m.level = 'pin' }
          else m.level = 'pin-add'
          break
        }
        case 'pin': {
          const pins = [...host.pinned()]
          const i = m.pin
          if (i >= pins.length) { m.level = 'pins'; break }
          if (ev.index === 0 && i > 0) { [pins[i - 1], pins[i]] = [pins[i], pins[i - 1]]; m.pin = i - 1 }
          else if (ev.index === 1 && i < pins.length - 1) { [pins[i + 1], pins[i]] = [pins[i], pins[i + 1]]; m.pin = i + 1 }
          else if (ev.index === 2) { pins.splice(i, 1); m.level = 'pins' }
          host.setPinned(pins)
          break
        }
        case 'pin-add': {
          const choices = host.apps().filter((a) => !host.pinned().includes(a.id))
          const a = choices[ev.index]
          if (a) host.setPinned([...host.pinned(), a.id])
          m.level = 'pins'
          break
        }
        case 'display': {
          const d = cfg.display
          const next = <T,>(list: T[], cur: T): T => list[(list.indexOf(cur) + 1) % list.length]
          if (ev.index === 0) host.setDisplay({ autoOff: next(AUTO_OFF_CHOICES, d.autoOff) })
          else if (ev.index === 1) host.setDisplay({ wake: next(WAKE_CHOICES.map((w) => w.value), d.wake) })
          else if (ev.index === 2) host.setDisplay({ tilt: next(TILT_CHOICES, d.tilt) })
          else if (ev.index === 3) host.setDisplay({ invert: !d.invert })
          else if (ev.index === 4) { m.level = 'scopes'; host.displayOffNow(); return true }
          break
        }
        case 'app-settings': {
          const a = host.apps().filter((x) => x.settings)[ev.index]
          m.level = 'scopes'
          if (a) host.openAppSettings(a.id)
          break
        }
        case 'menu-apps': {
          const o = MENU_APPS[ev.index]
          if (o) host.setMenu({ apps: o.value })
          m.level = 'scopes'
          break
        }
        case 'bindings': {
          const keys = Object.keys(cfg.gestures[m.scope])
          if (ev.index < keys.length) { m.gesture = keys[ev.index]; m.level = 'action' }
          else m.level = 'gesture'
          break
        }
        case 'gesture':
          m.gesture = GESTURE_CHOICES[ev.index] ?? 'double'; m.level = 'action'; break
        case 'action': {
          const a = ACTION_CHOICES[ev.index]
          if (!a) break
          if (a.id === 'open:') { m.level = 'app'; break }
          host.setBinding(m.scope, m.gesture, a.id === 'none' ? null : a.id)
          m.level = 'bindings'
          break
        }
        case 'app': {
          const app = host.apps()[ev.index]
          if (app) host.setBinding(m.scope, m.gesture, `open:${app.id}`)
          m.level = 'bindings'
          break
        }
      }
      ctx.render()
    },
  }
}

/** The phone page: every launcher app with up/down buttons; each move saves at once. */
const ORDER_PAGE = (home: string | null) => `
<style>
#order{list-style:none;padding:0;margin:8px 0}
#order li{display:flex;align-items:center;gap:6px;background:#2b2b2b;border-radius:10px;padding:8px 10px;margin:6px 0}
#order li .n{color:#888;width:22px;font-size:13px}#order li .t{flex:1;font-weight:600}
#order li button{padding:7px 11px;background:#3a3a3a;color:#ddd}
#order li.moved{outline:1px solid #3fbf7f}
.fixed{color:#999;font-size:13px;margin:4px 0}
</style>
<h2>Display</h2>
<p class="muted">For all of Slick, whatever app is open. The display turns off after this long without a gesture; a tap, or a head tilt if set, turns it back on.</p>
<div id="disp" class="muted">Loading…</div>
<p id="dmsg" class="muted"></p>
<h2>App order</h2>
<p class="muted">The order of the All apps list on the glasses. Changes save right away.</p>
${home ? `<p class="fixed">Always first: <b>${home.replace(/[<>&]/g, '')}</b> (your home app)</p>` : ''}
<ul id="order"><li class="muted">Loading…</li></ul>
<p id="msg" class="muted"></p>
<script>
let apps = []
const ul = document.getElementById('order'), msg = document.getElementById('msg')
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
function draw(moved) {
  ul.innerHTML = apps.map((a, i) => '<li' + (a.id === moved ? ' class="moved"' : '') + '><span class="n">' + (i + 1) + '</span><span class="t">' + esc(a.title) + '</span>'
    + '<button data-i="' + i + '" data-d="top"' + (i === 0 ? ' disabled' : '') + '>⤒</button>'
    + '<button data-i="' + i + '" data-d="-1"' + (i === 0 ? ' disabled' : '') + '>↑</button>'
    + '<button data-i="' + i + '" data-d="1"' + (i === apps.length - 1 ? ' disabled' : '') + '>↓</button></li>').join('')
}
async function load() {
  try { apps = (await omni.api('/order')).apps; draw() } catch (e) { ul.innerHTML = '<li>Could not load: ' + esc(e.message) + '</li>' }
}
ul.onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return
  const i = +b.dataset.i, d = b.dataset.d
  const [a] = apps.splice(i, 1)
  apps.splice(d === 'top' ? 0 : i + +d, 0, a)
  draw(a.id)
  msg.textContent = 'Saving…'
  try { apps = (await omni.api('/order', { method: 'POST', body: { ids: apps.map((x) => x.id) } })).apps; draw(a.id); msg.textContent = 'Saved. The glasses use the new order now.' }
  catch (err) { msg.textContent = 'Not saved: ' + err.message; load() }
}
load()

const disp = document.getElementById('disp'), dmsg = document.getElementById('dmsg')
const sel = (key, opts, cur) => '<label style="display:block;margin:8px 0">' + ({autoOff:'Turn display off after',wake:'Wake when',tilt:'Head tilt needed'})[key]
  + '<br><select data-k="' + key + '" style="width:100%;padding:8px;margin-top:4px">' + opts.map((o) => '<option value="' + o.value + '"' + (String(o.value) === String(cur) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select></label>'
function drawDisp(r) {
  const d = r.display, c = r.choices
  disp.classList.remove('muted')
  disp.innerHTML = sel('autoOff', c.autoOff, d.autoOff) + sel('wake', c.wake, d.wake) + sel('tilt', c.tilt.map((v) => ({ value: v, label: v + '°' })), d.tilt)
    + '<label style="display:block;margin:8px 0"><input type="checkbox" data-k="invert"' + (d.invert ? ' checked' : '') + '> Invert up/down (if looking up acts like down)</label>'
}
async function loadDisp() { try { drawDisp(await omni.api('/display')) } catch (e) { disp.textContent = 'Could not load: ' + e.message } }
disp.onchange = async (e) => {
  const k = e.target.dataset.k; if (!k) return
  const v = k === 'invert' ? e.target.checked : k === 'wake' ? e.target.value : Number(e.target.value)
  dmsg.textContent = 'Saving…'
  try { drawDisp(await omni.api('/display', { method: 'POST', body: { [k]: v } })); dmsg.textContent = 'Saved. The glasses use it now.' }
  catch (err) { dmsg.textContent = 'Not saved: ' + err.message; loadDisp() }
}
loadDisp()
</script>`
