import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { assetsRepo, settingsRepo } from '@/lib/db'
import { BACKDROPS, MAX_BACKDROP_BYTES, prepareBackdrop } from '@/lib/backdrops'
import { useObjectUrl } from '@/hooks/useObjectUrl'
import type { BackdropId, Settings } from '@/types'
import { cn } from '@/lib/cn'

/**
 * Choosing what the book rests on.
 *
 * Swatches rather than words, because "Slate" and "Dusk" are meaningless until
 * you have seen them — the same reasoning as the flip-style picker, which shows
 * each turn rather than naming it.
 *
 * A reader's own image is the last tile, and it behaves as a preset once set:
 * it stays in the row so switching back to it is one tap, not another trip
 * through a file dialog.
 */
export function BackdropPicker({ settings }: { settings: Settings }) {
  const custom = useLiveQuery(() => assetsRepo.get('backdrop'), [])
  const customUrl = useObjectUrl(custom?.blob)
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<Settings>) => void settingsRepo.update(patch)

  const choose = (id: BackdropId) => {
    const preset = BACKDROPS.find((b) => b.id === id)
    // Moving to a new surface takes that surface's own veil, so picking
    // "Linen" after a heavily dimmed photograph does not arrive washed grey.
    set({ backdrop: id, ...(preset ? { backdropDim: preset.dim } : {}) })
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    setError(null)

    if (!file.type.startsWith('image/')) {
      setError('That file is not an image.')
      return
    }
    if (file.size > MAX_BACKDROP_BYTES) {
      setError(`That image is ${Math.round(file.size / 1024 / 1024)}MB — the limit is 12MB.`)
      return
    }

    setBusy(true)
    try {
      const blob = await prepareBackdrop(file)
      await assetsRepo.put('backdrop', blob)
      // A photograph carries far more detail than a synthesised surface, so it
      // arrives veiled harder than any preset would be. The reader can pull it
      // straight back with the slider below.
      set({ backdrop: 'custom', backdropDim: 0.32 })
    } catch {
      setError('That image could not be read.')
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function removeCustom() {
    await assetsRepo.remove('backdrop')
    if (settings.backdrop === 'custom') choose('walnut')
  }

  return (
    <div className="mb-5">
      <p className="mb-2 text-[0.625rem] font-medium uppercase tracking-[0.11em] text-ink-muted">
        Background
      </p>

      <div className="grid grid-cols-6 gap-1.5">
        {BACKDROPS.map((preset) => (
          <Swatch
            key={preset.id}
            label={preset.label}
            hint={preset.hint}
            url={preset.url}
            active={settings.backdrop === preset.id}
            onClick={() => choose(preset.id)}
          />
        ))}

        {customUrl ? (
          <Swatch
            label="Yours"
            hint="Your own image"
            url={customUrl}
            active={settings.backdrop === 'custom'}
            onClick={() => choose('custom')}
          />
        ) : (
          <Swatch
            label="Add"
            hint="Use your own image"
            url={null}
            active={false}
            busy={busy}
            onClick={() => fileInput.current?.click()}
            icon={<ImagePlus size={14} strokeWidth={1.7} />}
          />
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />

      {error && <p className="mt-2 text-[0.6875rem] text-[#a13b3b]">{error}</p>}

      {customUrl && (
        <div className="mt-2 flex items-center gap-3 text-[0.6875rem]">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
          >
            {busy ? 'Preparing…' : 'Replace image'}
          </button>
          <button
            type="button"
            onClick={() => void removeCustom()}
            className="flex items-center gap-1 text-ink-muted underline-offset-2 hover:text-ink hover:underline"
          >
            <Trash2 size={12} strokeWidth={1.7} />
            Remove
          </button>
        </div>
      )}

      {settings.backdrop !== 'none' && (
        <div className="mt-3">
          <div className="flex items-center gap-3">
            <span className="w-10 shrink-0 text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
              Dim
            </span>
            <input
              type="range"
              min={0}
              max={0.85}
              step={0.01}
              value={settings.backdropDim}
              onChange={(e) => set({ backdropDim: Number(e.target.value) })}
              aria-label="How far the background is dimmed"
              className="w-full accent-[var(--accent)]"
            />
            <span className="w-9 shrink-0 text-right text-[0.6875rem] tabular-nums text-ink-faint">
              {Math.round(settings.backdropDim * 100)}%
            </span>
          </div>
          <p className="mt-1 text-[0.625rem] leading-tight text-ink-faint">
            Turn it up if the background competes with the page.
          </p>
        </div>
      )}
    </div>
  )
}

function Swatch({
  label,
  hint,
  url,
  active,
  onClick,
  busy = false,
  icon,
}: {
  label: string
  hint: string
  url: string | null
  active: boolean
  onClick: () => void
  busy?: boolean
  icon?: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={hint}
      className={cn(
        'group rounded-lg border p-0.5 transition-colors duration-150',
        active
          ? 'border-[var(--accent)] bg-[var(--accent-wash)]'
          : 'border-[var(--rule)] hover:border-[var(--rule-strong)]',
      )}
    >
      <span
        className="grid h-9 w-full place-items-center overflow-hidden rounded-[5px] bg-[var(--surface-sunken)] text-ink-faint"
        style={
          url
            ? { backgroundImage: `url(${JSON.stringify(url)})`, backgroundSize: 'cover', backgroundPosition: 'center' }
            : undefined
        }
      >
        {busy ? <Loader2 size={14} className="animate-spin" strokeWidth={1.7} /> : icon}
      </span>
      <span
        className={cn(
          'mt-0.5 block truncate text-center text-[0.5625rem]',
          active ? 'text-ink' : 'text-ink-faint',
        )}
      >
        {label}
      </span>
    </button>
  )
}
