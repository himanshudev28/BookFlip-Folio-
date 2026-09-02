import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { LandingPage } from '@/pages/Landing'
import { LibraryPage } from '@/pages/Library'
import { HighlightsPage } from '@/pages/Highlights'
import { BookmarksPage } from '@/pages/Bookmarks'
import { DiscoverPage } from '@/pages/Discover'
import { JournalPage } from '@/pages/Journal'
import { NotesPage } from '@/pages/Notes'
import { SettingsPage } from '@/pages/Settings'
import { PwaBanners } from '@/components/ui/PwaBanners'
import { useAdvancedMotionAttribute } from '@/hooks/useAdvancedMotion'
import { useSettings } from '@/hooks/useSettings'
import { settingsRepo } from '@/lib/db'
import { applyTheme, watchSystemTheme } from '@/lib/theme'

// Route-split: pdf.js is ~1MB of worker plus its main entry, and the shelf
// must not pay for the reader. These are the only two routes that touch it.
const ReaderPage = lazy(() => import('@/pages/Reader').then((m) => ({ default: m.ReaderPage })))
const PdfHarnessPage = lazy(() => import('@/pages/PdfHarness').then((m) => ({ default: m.PdfHarnessPage })))

export default function App() {
  const settings = useSettings()

  // Publishes the set-piece switch to CSS, for the animations that are drawn
  // by keyframes rather than by Motion. See `useAdvancedMotionAttribute`.
  useAdvancedMotionAttribute()

  // Bring a returning reader's settings up to the current shipped defaults,
  // once, before anything reads them for real. Guarded inside the repo, so
  // StrictMode's second pass is a no-op rather than a second write.
  useEffect(() => {
    void settingsRepo.applyDefaultUpgrades()
  }, [])

  // Settings are the source of truth for the theme; localStorage is only the
  // paint-time cache the inline script in index.html reads.
  useEffect(() => {
    applyTheme(settings.theme)
    if (settings.theme !== 'system') return
    return watchSystemTheme(() => applyTheme('system'))
  }, [settings.theme])

  return (
    <>
      <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/library" element={<LibraryPage />} />
      <Route
        path="/read/:bookId"
        element={
          <Suspense fallback={<div className="h-dvh bg-[var(--surface-sunken)]" />}>
            <ReaderPage />
          </Suspense>
        }
      />
      <Route path="/discover" element={<DiscoverPage />} />
      <Route path="/highlights" element={<HighlightsPage />} />
      <Route path="/notes" element={<NotesPage />} />
      <Route path="/bookmarks" element={<BookmarksPage />} />
      <Route path="/journal" element={<JournalPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      {/* Dev-only: exercises the PDF engine directly. Tree-shaken from prod. */}
      {import.meta.env.DEV && (
        <Route path="/_pdf" element={<Suspense fallback={null}><PdfHarnessPage /></Suspense>} />
      )}
      <Route path="*" element={<Navigate to="/library" replace />} />
      </Routes>
      <PwaBanners />
    </>
  )
}
