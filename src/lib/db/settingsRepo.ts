import { db } from './schema'
import type { Settings } from '@/types'
import { DEFAULT_BACKDROP } from '@/lib/backdrops'
import { DEFAULT_SOURCES } from '@/lib/discovery/sources'

/**
 * Bumped whenever a shipped default changes in a way existing readers should
 * follow. Each bump gets a numbered case in `applyDefaultUpgrades` below.
 *
 *   1 — the premium page turn became the default. It was held back behind
 *       `curl` while it was new; it is the best turn Folio has, it falls back
 *       to the strip renderer on its own if the device cannot draw it, and
 *       there is no reason to make anyone go and find it.
 */
export const DEFAULTS_VERSION = 1

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  theme: 'system',
  pageMode: 'double',
  paperMode: 'paper',
  animationMode: 'realistic',
  flipStyle: 'premium',
  readingDirection: 'ltr',
  zoomMode: 'fit-page',
  customZoom: 1,
  chromeMode: 'auto-hide',
  // Off by default: a reading app that makes noise unasked is an intrusion.
  soundVolume: 0,
  // On. The set pieces are how the product introduces itself, and the switch
  // exists for the reader who has met it and would now rather it got out of
  // the way — which is not the state anyone starts in.
  advancedMotion: true,
  // Silence, for the same reason. Ambience is a thing a reader goes and asks
  // for; a book that starts raining when you open it is not atmosphere.
  ambience: 'none',
  ambienceVolume: 0.35,
  // Covers first. The shelf view is the more beautiful of the two and the one
  // worth showing a new reader, but it is spines — and a shelf of spines is
  // unreadable until the titles are ones you already know.
  shelfView: 'grid',
  librarySort: 'added',
  discoverySources: [...DEFAULT_SOURCES],
  backdrop: DEFAULT_BACKDROP,
  backdropDim: 0.15,
  installPromptDismissedAt: null,
  recentSearches: [],
  defaultsVersion: DEFAULTS_VERSION,
}

/**
 * Guards the upgrade against StrictMode's double-invoked effects and against
 * two callers arriving at once. `update` is a read-modify-write, so a genuine
 * second run could clobber the first.
 */
let upgrades: Promise<void> | null = null

export const settingsRepo = {
  async get(): Promise<Settings> {
    const stored = await db.settings.get('settings')
    // Spread over the defaults so a schema addition never returns undefined
    // for a field that shipped after the user's row was written.
    return { ...DEFAULT_SETTINGS, ...stored, id: 'settings' }
  },

  async update(patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
    const current = await settingsRepo.get()
    await db.settings.put({ ...current, ...patch, id: 'settings' })
  },

  async pushRecentSearch(query: string, limit = 8): Promise<void> {
    const q = query.trim()
    if (!q) return
    const current = await settingsRepo.get()
    const next = [q, ...current.recentSearches.filter((s) => s !== q)].slice(0, limit)
    await settingsRepo.update({ recentSearches: next })
  },

  async clearRecentSearches(): Promise<void> {
    await settingsRepo.update({ recentSearches: [] })
  },

  /**
   * Brings an existing reader's settings up to the current generation of
   * defaults. Runs once per version, at startup.
   *
   * The rule it follows: only ever move a value that this app put there. A row
   * still holding the old shipped default is a row that was never asked about,
   * so it follows the new one; anything the reader has since chosen for
   * themselves is theirs and is left exactly alone — including choosing, later,
   * the very value the upgrade moved them off, because the marker is already
   * set by then and this never runs again.
   */
  async applyDefaultUpgrades(): Promise<void> {
    upgrades ??= (async () => {
      const stored = await db.settings.get('settings')
      // No row at all: DEFAULT_SETTINGS is already current, nothing to move.
      if (!stored) return
      if ((stored.defaultsVersion ?? 0) >= DEFAULTS_VERSION) return

      const patch: Partial<Omit<Settings, 'id'>> = { defaultsVersion: DEFAULTS_VERSION }

      // v1 — the premium turn became the default. `undefined` is a row written
      // before styles existed; 'curl' is the default it would have been given.
      if (stored.flipStyle === undefined || stored.flipStyle === 'curl') {
        patch.flipStyle = 'premium'
      }

      await settingsRepo.update(patch)
    })()
    return upgrades
  },
}
