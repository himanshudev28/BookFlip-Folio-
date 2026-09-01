import { NavLink, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { Bookmark, Compass, Highlighter, Library, NotebookPen, Settings as SettingsIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Wordmark } from './Wordmark'
import { cn } from '@/lib/cn'

const PRIMARY = [
  { to: '/library', label: 'Library', icon: Library },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/highlights', label: 'Highlights', icon: Highlighter },
  { to: '/bookmarks', label: 'Bookmarks', icon: Bookmark },
  // A destination like the three above it, not a setting: it is somewhere you
  // go to read something, so it belongs in the primary nav rather than behind
  // the gear.
  { to: '/journal', label: 'Journal', icon: NotebookPen },
] as const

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
 * and Settings — and the rail is `md:flex`. Without the top bar, Settings is
 * not merely hard to find on a phone: there is no route to it at all. The
 * bottom bar stays at four, because Settings is not a place you go as often as
 * the four that are there, and a fifth tab would cramp all of them to say so.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation()

  return (
    <div className="flex min-h-dvh">
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh w-[204px] shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--surface)] px-4 py-6 md:flex">
        <div className="px-2.5 pb-8">
          <Wordmark to="/" />
        </div>

        <nav className="flex flex-1 flex-col gap-0.5">
          {PRIMARY.map((item) => (
            <RailLink key={item.to} {...item} active={location.pathname.startsWith(item.to)} />
          ))}
        </nav>

        <div className="flex flex-col gap-0.5 border-t border-[var(--rule)] pt-3">
          <RailLink
            to="/settings"
            label="Settings"
            icon={SettingsIcon}
            active={location.pathname.startsWith('/settings')}
          />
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
              location.pathname.startsWith('/settings') ? 'text-[var(--accent)]' : 'text-ink-muted',
            )}
          >
            <SettingsIcon size={19} strokeWidth={1.7} />
          </NavLink>
        </header>

        <main className="min-w-0 flex-1 pb-[env(safe-area-inset-bottom)]">{children}</main>
      </div>

      {/* Mobile bottom bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-[var(--rule)] bg-[var(--surface)]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        {PRIMARY.map(({ to, label, icon: Icon }) => {
          const active = location.pathname.startsWith(to)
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
      </nav>
    </div>
  )
}

function RailLink({
  to,
  label,
  icon: Icon,
  active,
}: {
  to: string
  label: string
  icon: typeof Library
  active: boolean
}) {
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
