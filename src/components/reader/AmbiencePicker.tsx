import { CloudRain, Coffee, Flame, Library, Minus } from 'lucide-react'
import { settingsRepo } from '@/lib/db'
import { AMBIENCE_LABELS } from '@/lib/ambience'
import { cn } from '@/lib/cn'
import type { AmbienceId, Settings } from '@/types'

const ROOMS: Array<{ id: AmbienceId; icon: typeof Minus }> = [
  { id: 'none', icon: Minus },
  { id: 'rain', icon: CloudRain },
  { id: 'fire', icon: Flame },
  { id: 'library', icon: Library },
  { id: 'cafe', icon: Coffee },
]

/**
 * Ambient (spec §23).
 *
 * Five small tiles and one slider, and nothing else — no waveform, no now
 * playing, no fade times to set. The brief asked for this not to feel like a
 * music player, and the way to honour that is to give it nothing a player
 * would have. Silence is the first tile rather than a way of switching the
 * feature off, because it is a choice among the five, and it is the default.
 */
export function AmbiencePicker({ settings }: { settings: Settings }) {
  const active = settings.ambience
  const silent = active === 'none'

  return (
    <div className="mb-5">
      <p className="mb-2 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
        Ambient
      </p>

      <div className="grid grid-cols-5 gap-1.5">
        {ROOMS.map(({ id, icon: Icon }) => {
          const on = active === id
          return (
            <button
              key={id}
              onClick={() => void settingsRepo.update({ ambience: id })}
              aria-pressed={on}
              title={AMBIENCE_LABELS[id]}
              className={cn(
                'flex flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 transition-colors duration-150',
                on
                  ? 'border-[var(--accent)] bg-[var(--accent-wash)] text-ink'
                  : 'border-[var(--rule)] text-ink-muted hover:border-[var(--rule-strong)] hover:text-ink-secondary',
              )}
            >
              <Icon size={16} strokeWidth={on ? 1.9 : 1.5} />
              <span className="text-[0.625rem] leading-none">{AMBIENCE_LABELS[id]}</span>
            </button>
          )
        })}
      </div>

      {/* The slider only exists once there is something to set the level of. */}
      {!silent && (
        <div className="mt-3 flex items-center gap-3">
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={settings.ambienceVolume}
            onChange={(e) => void settingsRepo.update({ ambienceVolume: Number(e.target.value) })}
            aria-label="Ambient volume"
            className="w-full accent-[var(--accent)]"
          />
          <span className="w-9 shrink-0 text-right text-[0.6875rem] tabular-nums text-ink-faint">
            {Math.round(settings.ambienceVolume * 100)}%
          </span>
        </div>
      )}

      <p className="mt-2 text-[0.6875rem] leading-relaxed text-ink-faint">
        {silent
          ? 'Reading is quiet by default.'
          : 'Made on your device, so it keeps going with no connection.'}
      </p>
    </div>
  )
}
