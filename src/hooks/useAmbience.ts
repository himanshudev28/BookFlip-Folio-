import { useEffect } from 'react'
import { resumeAmbience, setAmbience, stopAmbience } from '@/lib/ambience'
import type { AmbienceId } from '@/types'

/**
 * Keeps the chosen room sounding for as long as this screen is open.
 *
 * Mounted by the reader, and by the settings page so the picker can be
 * auditioned — in both places leaving the screen ends it, which is the
 * behaviour that needs no explaining. There is no global player: ambience that
 * followed the reader out to their library and kept raining over the shelf
 * would be a thing to go and switch off, and this is meant to be the opposite
 * of that.
 */
export function useAmbience(id: AmbienceId, volume: number, active: boolean): void {
  /**
   * No cleanup on this one, on purpose.
   *
   * `setAmbience` already crossfades one room into another and rides the gain
   * when only the volume moved. Tearing down here as well would mean every
   * step of the volume slider stopped the rain and started it again from
   * silence, which is both audible and expensive.
   */
  useEffect(() => {
    if (!active) {
      stopAmbience()
      return
    }
    setAmbience(id, volume)
  }, [id, volume, active])

  // Leaving the screen is the one thing that does end it.
  useEffect(() => () => stopAmbience(), [])

  // A room chosen in an earlier session cannot start on load: the audio context
  // is suspended until the reader touches something. This picks it up at the
  // first opportunity the browser allows.
  useEffect(() => {
    if (!active || id === 'none') return
    const wake = () => resumeAmbience()
    window.addEventListener('pointerdown', wake, { passive: true })
    window.addEventListener('keydown', wake, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [active, id])

  /**
   * Silence while the tab is away.
   *
   * Not only good manners — the grain scheduler runs on a `setInterval`, which
   * a background tab throttles to once a second or worse. Left running, it
   * would fall behind the audio clock and then dump a minute of raindrops at
   * once the moment the reader came back.
   */
  useEffect(() => {
    if (!active || id === 'none') return
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopAmbience()
      else setAmbience(id, volume)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [active, id, volume])
}
