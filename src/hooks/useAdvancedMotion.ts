import { useEffect } from 'react'
import { useReducedMotion } from './useReducedMotion'
import { useSettings } from './useSettings'

/**
 * Whether the choreographed sequences should play (spec §38).
 *
 * Two conditions, and the order of them is the whole point. The reader's own
 * switch is consulted, but a system-level request for reduced motion overrides
 * it in one direction only: it can turn these off, never on. Someone who has
 * told their operating system that motion makes them ill has not left a
 * preference for this app to weigh against its own.
 *
 * Note what this does *not* cover: page turns, hovers, sheet transitions, the
 * shelf reflowing. Those follow `animationMode` and `prefers-reduced-motion`
 * as they always have. Turning the set pieces off is not the same as turning
 * the app's motion off, and conflating the two would make this switch a worse
 * version of a control that already exists.
 */
export function useAdvancedMotion(): boolean {
  const reduced = useReducedMotion()
  const settings = useSettings()
  return settings.advancedMotion && !reduced
}

/**
 * Publishes the same answer to CSS, as `data-motion` on the document element.
 *
 * The highlight stroke is drawn by a keyframe animation rather than by Motion,
 * because it belongs to a layer that is deliberately memoised on primitive
 * props — threading a boolean down to it would cost the page turn its memo.
 * An attribute on the root is how that layer, and anything else CSS-driven,
 * can be told without being handed a prop.
 *
 * Mounted once, by the app.
 */
export function useAdvancedMotionAttribute(): void {
  const advanced = useAdvancedMotion()
  useEffect(() => {
    document.documentElement.dataset.motion = advanced ? 'full' : 'plain'
  }, [advanced])
}
