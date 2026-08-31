import type { Transition } from 'motion/react'

/**
 * Motion vocabulary (spec §37).
 *
 * Animation has hierarchy here: the hero is cinematic, a page turn is fast
 * enough to feel responsive, and micro-interactions sit in the 100–300ms band.
 * Using named transitions rather than ad-hoc numbers is what keeps the whole
 * product feeling like one hand made it.
 */

/** 100–300ms band: hovers, toggles, fades. */
export const micro: Transition = { duration: 0.18, ease: [0.22, 1, 0.36, 1] }

/** Something lifting off the desk — a card, a sheet, a book on hover. */
export const lift: Transition = { type: 'spring', stiffness: 420, damping: 34, mass: 0.7 }

/** A physical object settling: modals, panels, a book landing on the shelf. */
export const settle: Transition = { type: 'spring', stiffness: 260, damping: 28, mass: 0.9 }

/**
 * The page turn. Stiff enough to feel responsive, damped enough not to wobble.
 *
 * Deliberately not annotated `Transition`: this is passed to `animate()` on a
 * MotionValue, whose overloads take `ValueAnimationTransition<number>`. The
 * broad union would push overload resolution onto the object-target signature.
 */
export const pageTurn = { type: 'spring', stiffness: 210, damping: 30, mass: 1.1 } as const

/** Slow and cinematic — landing hero only. */
export const cinematic: Transition = { duration: 1.1, ease: [0.16, 1, 0.3, 1] }

/** Cursor-follow parallax: heavily damped so it never feels twitchy. */
export const parallax: Transition = { type: 'spring', stiffness: 90, damping: 22, mass: 0.6 }

/** Collapses any transition to instant when the user asks for less motion. */
export const still: Transition = { duration: 0 }

export function maybe(transition: Transition, reduced: boolean): Transition {
  return reduced ? still : transition
}
