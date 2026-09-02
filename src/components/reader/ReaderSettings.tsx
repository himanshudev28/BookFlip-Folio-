import { Volume2, VolumeX } from 'lucide-react'
import { playPageTurn } from '@/lib/sound'
import { FlipStylePicker } from './FlipStylePicker'
import { BackdropPicker } from './BackdropPicker'
import { AmbiencePicker } from './AmbiencePicker'
import { settingsRepo } from '@/lib/db'
import type { AnimationMode, PageMode, PaperMode, ReadingDirection, Settings, ZoomMode } from '@/types'
import { cn } from '@/lib/cn'

/**
 * A row of mutually exclusive options, styled as printed tabs.
 *
 * The selected pill slides between options using a plain positioned element
 * and a CSS transition — deliberately NOT Motion's `layoutId`.
 *
 * The shared-layout version of this looked identical but was a trap: once a
 * layout animation had run inside this panel, the sheet's `AnimatePresence`
 * exit never completed, so the panel and its full-screen overlay stayed
 * mounted and swallowed every subsequent click. Changing any reading setting
 * left the whole app apparently frozen. A CSS transition cannot deadlock an
 * unmount, so it is the right tool here.
 */
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  const n = options.length

  return (
    <div className="mb-5">
      <p className="mb-2 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">{label}</p>
      <div
        className="relative grid rounded-lg bg-[var(--surface-sunken)] p-1"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-1 top-1 rounded-md bg-[var(--surface-raised)] shadow-[var(--shadow-sm)] transition-[left] duration-200 ease-[var(--ease-paper)] motion-reduce:transition-none"
          style={{
            width: `calc((100% - 0.5rem) / ${n})`,
            left: `calc(0.25rem + ${index} * ((100% - 0.5rem) / ${n}))`,
          }}
        />
        {options.map((opt) => {
          const active = opt.value === value
          return (
            <button
              key={opt.value}
              onClick={() => onChange(opt.value)}
              aria-pressed={active}
              className={cn(
                'relative z-10 rounded-md px-2 py-1.5 text-[0.75rem] transition-colors duration-150',
                active ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary',
              )}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function ReaderSettings({ settings, canDouble }: { settings: Settings; canDouble: boolean }) {
  const set = (patch: Partial<Settings>) => void settingsRepo.update(patch)

  return (
    <div>
      {/* Scrolling is offered at every width. Only the spread needs the room,
          and a phone is where a continuous column is most often wanted. */}
      <Choice<PageMode>
        label="Page layout"
        // What the reader is *actually* showing. A stored 'double' on a narrow
        // window is rendered as single, and a picker that offered neither would
        // sit with nothing selected while claiming to describe the view.
        value={canDouble || settings.pageMode !== 'double' ? settings.pageMode : 'single'}
        onChange={(pageMode) => set({ pageMode })}
        options={
          canDouble
            ? [
                { value: 'single', label: 'Single' },
                { value: 'double', label: 'Book' },
                { value: 'scroll', label: 'Scroll' },
              ]
            : [
                { value: 'single', label: 'Single' },
                { value: 'scroll', label: 'Scroll' },
              ]
        }
      />

      <Choice<PaperMode>
        label="Paper"
        value={settings.paperMode}
        onChange={(paperMode) => set({ paperMode })}
        options={[
          { value: 'paper', label: 'Paper' },
          { value: 'warm', label: 'Warm' },
          { value: 'dark', label: 'Dark' },
        ]}
      />

      <BackdropPicker settings={settings} />

      <Choice<ZoomMode>
        label="Zoom"
        value={settings.zoomMode}
        onChange={(zoomMode) => set({ zoomMode })}
        options={[
          { value: 'fit-page', label: 'Fit page' },
          { value: 'fit-width', label: 'Fit width' },
          { value: 'custom', label: 'Custom' },
        ]}
      />

      {settings.zoomMode === 'custom' && (
        <div className="mb-5 -mt-2">
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.1}
            value={settings.customZoom}
            onChange={(e) => set({ customZoom: Number(e.target.value) })}
            className="w-full accent-[var(--accent)]"
            aria-label="Custom zoom level"
          />
          <p className="mt-1 text-right text-[0.6875rem] tabular-nums text-ink-faint">
            {Math.round(settings.customZoom * 100)}%
          </p>
        </div>
      )}

      <FlipStylePicker value={settings.flipStyle} onChange={(flipStyle) => set({ flipStyle })} />

      {/* How *much* motion, as opposed to which style: an accessibility and
          battery control, which is why it stays a separate row rather than a
          fourth card in the picker above. */}
      <Choice<AnimationMode>
        label="Motion"
        value={settings.animationMode}
        onChange={(animationMode) => set({ animationMode })}
        options={[
          { value: 'realistic', label: 'Full' },
          { value: 'reduced', label: 'Simplified' },
          { value: 'off', label: 'Off' },
        ]}
      />

      <Choice<ReadingDirection>
        label="Reading direction"
        value={settings.readingDirection}
        onChange={(readingDirection) => set({ readingDirection })}
        options={[
          { value: 'ltr', label: 'Left → right' },
          { value: 'rtl', label: 'Right → left' },
        ]}
      />

      <div className="mb-5">
        <p className="mb-2 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
          Page-turn sound
        </p>
        <div className="flex items-center gap-3">
          <button
            onClick={() => set({ soundVolume: settings.soundVolume > 0 ? 0 : 0.5 })}
            aria-label={settings.soundVolume > 0 ? 'Mute page-turn sound' : 'Enable page-turn sound'}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--surface-sunken)] text-ink-secondary transition-colors hover:text-ink"
          >
            {settings.soundVolume > 0 ? <Volume2 size={16} strokeWidth={1.7} /> : <VolumeX size={16} strokeWidth={1.7} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.soundVolume}
            onChange={(e) => set({ soundVolume: Number(e.target.value) })}
            // Preview on release, so dragging the slider does not chatter.
            onPointerUp={() => settings.soundVolume > 0 && playPageTurn(0.9, settings.soundVolume)}
            aria-label="Page-turn sound volume"
            className="w-full accent-[var(--accent)]"
          />
          <span className="w-10 shrink-0 text-right text-[0.6875rem] tabular-nums text-ink-faint">
            {settings.soundVolume > 0 ? `${Math.round(settings.soundVolume * 100)}%` : 'Off'}
          </span>
        </div>
      </div>

      <AmbiencePicker settings={settings} />

      <Choice<Settings['chromeMode']>
        label="Controls"
        value={settings.chromeMode}
        onChange={(chromeMode) => set({ chromeMode })}
        options={[
          { value: 'auto-hide', label: 'Auto-hide' },
          { value: 'always', label: 'Always visible' },
        ]}
      />

      <div className="mt-7 border-t border-[var(--rule)] pt-4">
        <p className="mb-2.5 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
          Keyboard
        </p>
        <dl className="space-y-1.5 text-[0.75rem]">
          {[
            ['→  Space', 'Next page'],
            ['←', 'Previous page'],
            ['B', 'Bookmark this page'],
            ['F', 'Fullscreen'],
            ['Esc', 'Close / leave reader'],
          ].map(([key, meaning]) => (
            <div key={key} className="flex justify-between gap-4">
              <dt className="font-mono text-[0.6875rem] text-ink-secondary">{key}</dt>
              <dd className="text-ink-muted">{meaning}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
