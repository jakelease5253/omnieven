// Shell configuration: which gesture does what on the dashboard's own
// screens. Persisted in data/config.json, editable on the glasses (Settings)
// or through GET/PUT /api/config.

/**
 * A gesture key is a single gesture or a `>`-separated sequence performed
 * within GESTURE_WINDOW_MS of each other, e.g. 'double', 'tap>longpress'.
 * `tap` also matches a list selection (`select`) so sequences work on the
 * home list. 'release' never takes part in sequences.
 */
export type Gesture = 'tap' | 'double' | 'longpress' | 'up' | 'down'
export type GestureKey = string

/**
 * Actions:
 *   home          back to the home list
 *   exit          system exit dialog
 *   quit          leave immediately, no dialog
 *   blank         display off (blank screen) until the next gesture
 *   config        open the on-glasses Settings screen
 *   open:<id>     switch to an app
 *   next-app / prev-app   cycle through the home list
 *   notify:<text> flash a toast
 *   none          explicitly do nothing (masks a default)
 */
export type Action = string

export interface GestureBindings { [gesture: GestureKey]: Action }

export interface MenuConfig {
  /** which other apps to list in an app's contextual menu */
  apps: 'none' | 'folder' | 'all'
  /** app ids always listed (as "Open: <title>") */
  pinned: string[]
  /** include a Settings item in every app menu */
  settings: boolean
}

/**
 * Input debouncing. The round trip glasses → server → glasses can take a
 * noticeable moment (BLE page rebuilds especially), and a tap that seems to do
 * nothing tends to get repeated.
 */
export interface InputConfig {
  /** drop a gesture that repeats the previous one within this many ms (0 = off) */
  repeatMs: number
  /**
   * drop a gesture that repeats the previous one while the screen update that
   * previous one caused is still being drawn on the glasses
   */
  waitForRender: boolean
  /** …but never hold input back longer than this (ms) if a render is stuck */
  maxWaitMs: number
}

/**
 * Slick-wide display power: the display turns off after a quiet spell (no
 * gesture) while the app stays open, and comes back on a gesture or, if set,
 * when the head tilts up or down (IMU).
 */
export interface DisplayConfig {
  /** seconds without a gesture before the display turns off (0 = never) */
  autoOff: number
  /** while off, also wake on a head tilt: 'up', 'down', 'both', or 'tap' (gestures only) */
  wake: 'up' | 'down' | 'both' | 'tap'
  /** degrees of head tilt (from where the head was when it turned off) needed to wake */
  tilt: number
  /** swap up and down, for glasses that report pitch the other way */
  invert: boolean
}

export const AUTO_OFF_CHOICES = [0, 10, 15, 30, 60, 120, 300, 600]
export const WAKE_CHOICES: { value: DisplayConfig['wake']; label: string }[] = [
  { value: 'both', label: 'looking up or down' },
  { value: 'up', label: 'looking up' },
  { value: 'down', label: 'looking down' },
  { value: 'tap', label: 'tap only (no head tilt)' },
]
export const TILT_CHOICES = [10, 15, 25, 40]
export const autoOffLabel = (s: number): string => !s ? 'never' : s < 60 ? `${s} s` : `${s / 60} min`

export interface OmniConfig {
  /**
   * The home app (an app id, e.g. 'dashboard'): shown when the glasses connect and
   * whenever "home" is chosen; the app launcher is one step above it. '' = the
   * launcher itself is home.
   */
  home: string
  menu: MenuConfig
  /** app ids shown first on the home screen, in this order */
  pinned: string[]
  input: InputConfig
  display: DisplayConfig
  gestures: {
    /** home list, blank screen and API-pushed views — not inside apps */
    root: GestureBindings
    /** everywhere, checked before the current screen sees the gesture */
    global: GestureBindings
    /** inside apps, only when the app did not consume the gesture (onEvent returned true) */
    app: GestureBindings
  }
}

export const GESTURE_WINDOW_MS = 1500

export const DEFAULT_CONFIG: OmniConfig = {
  home: '',
  menu: { apps: 'none', pinned: [], settings: false },
  pinned: [],
  input: { repeatMs: 150, waitForRender: true, maxWaitMs: 2000 },
  display: { autoOff: 0, wake: 'both', tilt: 25, invert: false },
  gestures: {
    root: { double: 'exit', longpress: 'blank' },
    global: { 'tap>longpress': 'config' },
    app: { double: 'home' },
  },
}

/** Gesture keys offered by the Settings screen (any string works via the API). */
export const GESTURE_CHOICES: GestureKey[] = [
  'tap', 'double', 'longpress', 'up', 'down',
  'tap>longpress', 'double>longpress', 'longpress>tap', 'up>down', 'down>up', 'tap>tap>tap',
]
export const ACTION_CHOICES: { id: Action; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'exit', label: 'Exit (dialog)' },
  { id: 'quit', label: 'Quit immediately' },
  { id: 'blank', label: 'Display off' },
  { id: 'config', label: 'Settings' },
  { id: 'open:', label: 'Open app…' },
  { id: 'next-app', label: 'Next app' },
  { id: 'prev-app', label: 'Previous app' },
  { id: 'none', label: 'Nothing / unbind' },
]
