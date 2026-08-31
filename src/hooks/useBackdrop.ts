import { useLiveQuery } from 'dexie-react-hooks'
import { assetsRepo } from '@/lib/db'
import { backdropPreset } from '@/lib/backdrops'
import { useObjectUrl } from './useObjectUrl'
import type { BackdropId } from '@/types'

/**
 * Resolves the chosen backdrop to something CSS can use.
 *
 * A preset resolves synchronously to a bundled URL. A custom image has to come
 * back out of IndexedDB first, so `url` is null for a moment on the first
 * paint — which is why the reader keeps its flat ground colour underneath the
 * backdrop layer rather than relying on the image to cover it. The alternative,
 * holding the whole reader back until a decorative image has loaded, would
 * trade a background for a blank screen.
 */
export function useBackdrop(id: BackdropId): string | null {
  // Queried only when it is actually needed: reading a multi-megabyte blob out
  // of IndexedDB on every reader mount, to then not use it, is exactly the kind
  // of cost that never shows up in a profile as anything but "the reader feels
  // slow to open".
  const asset = useLiveQuery(() => (id === 'custom' ? assetsRepo.get('backdrop') : undefined), [id])
  const customUrl = useObjectUrl(id === 'custom' ? asset?.blob : null)

  if (id === 'custom') return customUrl
  return backdropPreset(id)?.url ?? null
}
