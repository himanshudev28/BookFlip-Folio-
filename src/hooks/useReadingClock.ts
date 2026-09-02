import { useEffect, useRef } from 'react'
import { readingRepo } from '@/lib/db/readingRepo'

/**
 * How long without any input before reading is assumed to have stopped.
 *
 * Generous on purpose. A reader can sit with a dense page for several minutes
 * without touching anything, and a journal that stopped counting after thirty
 * seconds of stillness would systematically under-report exactly the reading
 * worth recording. Five minutes is long enough to cover a slow page and short
 * enough that a tab left open overnight adds five minutes, not eight hours.
 */
const IDLE_MS = 5 * 60 * 1000

/** How often the accumulated time is written down. */
const FLUSH_MS = 20_000

const TICK_MS = 1000

/**
 * Measures time actually spent reading.
 *
 * The whole value of a reading journal is that its numbers are true, and the
 * easy implementation — start a timer when the reader opens a book, stop it
 * when they leave — is not. It counts the tab someone left open on Friday and
 * came back to on Monday, and a journal that claims sixty hours of reading in a
 * week is not flattering, it is discredited.
 *
 * So time accrues only while all of this holds:
 *
 *   - the document is visible: a background tab is not being read;
 *   - something has happened in the last five minutes — a key, a pointer, a
 *     scroll, a page turn;
 *   - the elapsed slice is plausible. Browsers throttle timers in hidden or
 *     backgrounded tabs and then deliver one enormous tick on return; that
 *     interval was not spent reading, and adding it is how an hour becomes six.
 *
 * Written down every twenty seconds, and on the way out — including `pagehide`,
 * because a phone browser reclaiming a tab never fires unmount and everything
 * since the last flush would otherwise be lost.
 */
export function useReadingClock(bookId: string | undefined, page: number, enabled: boolean): void {
  const pending = useRef({ seconds: 0, turns: 0 })
  const lastPage = useRef(page)
  // Read at flush time rather than captured by the effect: the timer is built
  // once per book and would otherwise bank every minute against whichever page
  // happened to be open when the reader first arrived.
  const pageRef = useRef(page)
  pageRef.current = page

  // Page turns are counted here rather than inside the clock effect, so that
  // turning a page does not tear down and rebuild the timer.
  useEffect(() => {
    if (lastPage.current === page) return
    lastPage.current = page
    pending.current.turns += 1
  }, [page])

  useEffect(() => {
    if (!bookId || !enabled) return

    let lastTick = performance.now()
    let lastActivity = Date.now()
    let disposed = false

    const noteActivity = () => {
      lastActivity = Date.now()
    }

    const reading = () =>
      document.visibilityState === 'visible' && Date.now() - lastActivity < IDLE_MS

    const tick = () => {
      const now = performance.now()
      const elapsed = (now - lastTick) / 1000
      lastTick = now
      // Three ticks' worth is the ceiling for one slice. Anything beyond that
      // is a throttled or suspended tab catching up, not reading.
      if (reading() && elapsed > 0 && elapsed < (TICK_MS * 3) / 1000) {
        pending.current.seconds += elapsed
      }
    }

    const flush = () => {
      const { seconds, turns } = pending.current
      if (seconds < 1 && turns === 0) return
      // Whole seconds are banked; the remainder stays pending so a long sitting
      // does not lose a fraction of a second on every single flush.
      const whole = Math.floor(seconds)
      pending.current = { seconds: seconds - whole, turns: 0 }
      if (whole > 0 || turns > 0) void readingRepo.record(bookId, whole, turns, pageRef.current)
    }

    const onVisibility = () => {
      // Bank what was earned before the tab went away, and treat coming back as
      // activity so the reader is not idle the moment they return.
      lastTick = performance.now()
      if (document.visibilityState === 'visible') noteActivity()
      else flush()
    }

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']
    for (const name of events) window.addEventListener(name, noteActivity, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)

    const ticker = window.setInterval(tick, TICK_MS)
    const flusher = window.setInterval(flush, FLUSH_MS)

    return () => {
      if (disposed) return
      disposed = true
      window.clearInterval(ticker)
      window.clearInterval(flusher)
      for (const name of events) window.removeEventListener(name, noteActivity)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
      tick()
      flush()
    }
  }, [bookId, enabled])
}
