import { Sheet } from '@/components/ui/Sheet'
import { settingsRepo } from '@/lib/db'
import type { Settings } from '@/types'
import { cn } from '@/lib/cn'

const SHORTCUTS: Array<[string, string]> = [
  ['→  /  Space', 'Next page'],
  ['←', 'Previous page'],
  ['B', 'Bookmark this page'],
  ['F', 'Fullscreen'],
  ['Esc', 'Close overlay or exit'],
]

/** A labelled row of mutually exclusive choices, styled as a printed toggle. */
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
  return (
    <div>
      <p className="mb-2 text-[0.6875rem] font-medium uppercase tracking-[0.09em] text-ink-muted">{label}</p>
      <div className="flex gap-1 rounded-lg bg-[var(--surface-sunken)] p-1">
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            aria-pressed={value === opt.value}
            className={cn(
              'flex-1 rounded-md px-2 py-1.5 text-[0.75rem] transition-colors duration-150',
              value === opt.value
                ? 'bg-[var(--surface-raised)] text-ink shadow-[var(--shadow-sm)]'
                : 'text-ink-muted hover:text-ink-secondary',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ReaderSettingsPanel({
  open,
  onClose,
  settings,
}: {
  open: boolean
  onClose: () => void
  settings: Settings
}) {
  const set = (patch: Partial<Settings>) => void settingsRepo.update(patch)

  return (
    <Sheet open={open} onClose={onClose} title="Reading" subtitle="How this book behaves." width="sm">
      <div className="space-y-6">
        <Choice
          label="Page layout"
          value={settings.pageMode}
          onChange={(pageMode) => set({ pageMode })}
          options={[
            { value: 'single', label: 'Single' },
            { value: 'double', label: 'Two-page' },
          ]}
        />
        <Choice
          label="Paper"
          value={settings.paperMode}
          onChange={(paperMode) => set({ paperMode })}
          options={[
            { value: 'paper', label: 'Paper' },
            { value: 'warm', label: 'Warm' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
        <Choice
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
          <div>
            <p className="mb-2 text-[0.6875rem] font-medium uppercase tracking-[0.09em] text-ink-muted">
              Scale · {Math.round(settings.customZoom * 100)}%
            </p>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.1}
              value={settings.customZoom}
              onChange={(e) => set({ customZoom: Number(e.target.value) })}
              className="w-full accent-[var(--accent)]"
            />
          </div>
        )}

        <Choice
          label="Page turn"
          value={settings.animationMode}
          onChange={(animationMode) => set({ animationMode })}
          options={[
            { value: 'realistic', label: 'Realistic' },
            { value: 'reduced', label: 'Reduced' },
            { value: 'off', label: 'Off' },
          ]}
        />
        <Choice
          label="Reading direction"
          value={settings.readingDirection}
          onChange={(readingDirection) => set({ readingDirection })}
          options={[
            { value: 'ltr', label: 'Left → Right' },
            { value: 'rtl', label: 'Right → Left' },
          ]}
        />
        <Choice
          label="Controls"
          value={settings.chromeMode}
          onChange={(chromeMode) => set({ chromeMode })}
          options={[
            { value: 'auto-hide', label: 'Auto-hide' },
            { value: 'always', label: 'Always visible' },
          ]}
        />

        <div className="border-t border-[var(--rule)] pt-5">
          <p className="mb-3 text-[0.6875rem] font-medium uppercase tracking-[0.09em] text-ink-muted">
            Keyboard
          </p>
          <dl className="space-y-2">
            {SHORTCUTS.map(([keys, desc]) => (
              <div key={keys} className="flex items-baseline justify-between gap-4">
                <dt className="shrink-0 font-ui text-[0.6875rem] tabular-nums text-ink-secondary">{keys}</dt>
                <dd className="text-right text-[0.75rem] text-ink-muted">{desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Sheet>
  )
}
