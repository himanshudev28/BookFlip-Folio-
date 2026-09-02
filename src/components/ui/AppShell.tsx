import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  Bookmark,
  Compass,
  Highlighter,
  Library,
  MoreHorizontal,
  NotebookPen,
  PenLine,
  Settings as SettingsIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Wordmark } from './Wordmark'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { maybe, micro, settle } from '@/lib/motion'
import { cn } from '@/lib/cn'

type NavItem = { to: string; label: string; icon: typeof Library }

/**
 * Everywhere you can go, in the order the rail lists them.
 *
 * `Library → Highlights → Notes` is the spine of it (spec §15): what you have,
 * what you marked in it, and what you made of it. Discover sits after the
 * library because it is how books arrive; Bookmarks and Journal are the two
 * records kept alongside.
 */
const PRIMARY: NavItem[] = [
  { to: '/library', label: 'Library', icon: Library },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/highlights', label: 'Highlights', icon: Highlighter },
  { to: '/notes', label: 'Notes', icon: PenLine },
  { to: '/bookmarks', label: 'Bookmarks', icon: Bookmark },
  { to: '/journal', label: 'Journal', icon: NotebookPen },
]

/**
 * The four that get a permanent tab on a phone.
 *
 * Not the four most important — the four you are in every day. Discover needs
 * a connection, and this is an app whose whole promise is that it works
 * without one; Bookmarks is somewhere you arrive from a book far more often
 * than from a tab. Both are one tap away under More, along with Settings.
 *
 * Six equal tabs across a phone is the alternative, and it makes all six
 * illegible to make two of them reachable.
 */
const MOBILE_TABS = ['/library', '/highlights', '/notes', '/journal']

/**
 * The app chrome (spec §38).
 *
 * Deliberately not a SaaS navbar: no avatar, no search in the bar, no
 * "Welcome back". A narrow column of quiet labels on the left, and on mobile a
 * compact bottom bar. The active item is marked with a burgundy rule at the
 * binding edge, animated between items with a shared layout id.
 *
 * Mobile carries a slim top bar as well, and it is not decoration. The rail
 * holds two things the bottom bar does not — the mark, which is the way home,
 * and Settings — and the rail is `md:flex`.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation()
  const reduced = useReducedMotion()
  const [moreOpen, setMoreOpen] = useState(false)

  const isActive = (to: string) => location.pathname.startsWith(to)
  const tabs = PRIMARY.filter((item) => MOBILE_TABS.includes(item.to))
  const overflow = PRIMARY.filter((item) => !MOBILE_TABS.includes(item.to))
  const overflowActive = overflow.some((item) => isActive(item.to))

  // A route change is the end of the sheet's usefulness. Without this, tapping
  // an item leaves the panel sitting over the page it just navigated to.
  useEffect(() => setMoreOpen(false), [location.pathname])

  return (
    <div className="flex min-h-dvh">
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh w-[204px] shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--surface)] px-4 py-6 md:flex">
        <div className="px-2.5 pb-8">
          <Wordmark to="/" />
        </div>

        <nav className="flex flex-1 flex-col gap-0.5">
          {PRIMARY.map((item) => (
            <RailLink key={item.to} {...item} active={isActive(item.to)} />
          ))}
        </nav>

        <div className="flex flex-col gap-0.5 border-t border-[var(--rule)] pt-3">
          <RailLink to="/settings" label="Settings" icon={SettingsIcon} active={isActive('/settings')} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-[var(--rule)] bg-[var(--surface)]/92 px-5 pt-[env(safe-area-inset-top)] backdrop-blur-md md:hidden">
          <div className="py-2.5">
            <Wordmark size="sm" to="/" />
          </div>

          <NavLink
            to="/settings"
            aria-label="Settings"
            className={cn(
              '-mr-2 grid h-10 w-10 place-items-center rounded-full transition-colors duration-150',
              isActive('/settings') ? 'text-[var(--accent)]' : 'text-ink-muted',
            )}
          >
            <SettingsIcon size={19} strokeWidth={1.7} />
          </NavLink>
        </header>

        <main className="min-w-0 flex-1 pb-[env(safe-area-inset-bottom)]">{children}</main>
      </div>

      {/* Mobile bottom bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-[var(--rule)] bg-[var(--surface)]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        {tabs.map(({ to, label, icon: Icon }) => {
          const active = isActive(to)
          return (
            <NavLink
              key={to}
              to={to}
              className={cn(
                'flex flex-1 flex-col items-center gap-1 py-2.5 text-[0.625rem] font-medium tracking-[0.02em] transition-colors duration-150',
                active ? 'text-[var(--accent)]' : 'text-ink-muted',
              )}
            >
              <Icon size={19} strokeWidth={active ? 2 : 1.6} />
              {label}
            </NavLink>
          )
        })}

        <button
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={cn(
            'flex flex-1 flex-col items-center gap-1 py-2.5 text-[0.625rem] font-medium tracking-[0.02em] transition-colors duration-150',
            overflowActive || moreOpen ? 'text-[var(--accent)]' : 'text-ink-muted',
          )}
        >
          <MoreHorizontal size={19} strokeWidth={overflowActive || moreOpen ? 2 : 1.6} />
          More
        </button>
      </nav>

      {/* The rest of the app, on a phone. */}
      <AnimatePresence>
        {moreOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
            <motion.div
              className="absolute inset-0 bg-[rgb(var(--shadow-color)/0.32)] backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={maybe(micro, reduced)}
              onClick={() => setMoreOpen(false)}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="More places"
              initial={reduced ? { opacity: 0 } : { y: '100%' }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: '100%' }}
              transition={maybe(settle, reduced)}
              className="relative rounded-t-2xl border-t border-[var(--rule)] bg-[var(--surface)] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[var(--shadow-raised)]"
            >
              <span
                aria-hidden
                className="mx-auto mb-3 block h-1 w-9 rounded-full bg-[var(--rule-strong)]"
              />
              {[...overflow, { to: '/settings', label: 'Settings', icon: SettingsIcon }].map(
                ({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-3 text-[0.9375rem] transition-colors duration-150',
                      isActive(to) ? 'bg-[var(--accent-wash)] text-ink' : 'text-ink-secondary',
                    )}
                  >
                    <Icon size={18} strokeWidth={1.7} />
                    {label}
                  </NavLink>
                ),
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}

function RailLink({ to, label, icon: Icon, active }: NavItem & { active: boolean }) {
  return (
    <NavLink
      to={to}
      className={cn(
        'relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[0.8125rem] transition-colors duration-150',
        active ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary',
      )}
    >
      {active && (
        <motion.span
          layoutId="rail-marker"
          className="absolute -left-4 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-r bg-[var(--accent)]"
          transition={{ type: 'spring', stiffness: 480, damping: 38 }}
        />
      )}
      <Icon size={17} strokeWidth={active ? 1.9 : 1.55} />
      <span className={active ? 'font-medium' : undefined}>{label}</span>
    </NavLink>
  )
}
