<div align="center">

# Folio

**Read your PDFs like books.**

A local-first PDF reader that treats a document as a physical object — paper that
bows as it lifts, a spine that casts a shadow, a page you can take by the corner
and peel back.

No account. No server. No tracking. Your library never leaves your device.

<br />

![React](https://img.shields.io/badge/React-18-20232a?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8?style=flat-square)
![Local first](https://img.shields.io/badge/data-100%25%20on--device-7d2f38?style=flat-square)

</div>

---

## What it is

Most PDF readers hand you a scrolling column of images. Folio renders the pages
with pdf.js and then puts those pages inside a real book — a two-page spread,
a gutter shadow, a fore edge, and a sheet that turns under your finger.

Everything is stored in IndexedDB on the machine you are reading on. There is no
backend to sign in to, and closing the tab loses nothing.

## Features

### The book
- **Four page-turn styles**, switchable while you read
- **Two-page spreads paired the way a real book is** — `[—,1]`, `[2,3]`, `[4,5]` — not the `1|2`, `3|4` that gives most PDF readers away
- **Drag to turn.** Take the fore edge and pull; release past a third and it completes, flick it and it goes anyway
- **Backdrops** — walnut, linen, slate, dusk, or your own photograph, with a dim dial so the book stays the subject
- **A page-turn sound**, off by default, because a reading app that makes noise unasked is an intrusion

### Reading
- **Highlights** in four colours, anchored to normalised page coordinates so they survive zoom, resize and re-render
- **Notes** attached to any highlight
- **Pen and highlighter** — freehand ink that works on scanned books with no text layer at all
- **Bookmarks**, and a page that collects every one of them
- **Paper modes** (paper / warm / dark), fit-width, fit-page and custom zoom
- **Right-to-left reading direction**

### Library
- **Drag a PDF anywhere** to import it. Covers, page counts and metadata are extracted on the way in
- **Continue reading** — position is saved on a debounce and flushed when you close the book
- **Discover** — search Open Library, and bring public-domain books straight home

### As an app
- **Installable PWA.** The library, the reader and the PDF engine all work with no connection
- Discovery is the only part that needs the network, and it degrades to an explicit offline state rather than breaking

---

## The page turn

The interesting part of this repository. Four styles, chosen in reading settings,
all driven from a single table of numbers in [`src/lib/flip.ts`](src/lib/flip.ts):

| Style | Character | How it is drawn |
|---|---|---|
| **Premium** *(default)* | A true fold — take a corner and peel it diagonally | WebGL. A deformed mesh with per-pixel lighting, so the highlight travels correctly over a fold at any angle |
| **Curl** | Paper bows as it lifts | CSS 3D. The sheet is cut into nested strips, each rotated a little more than the last, so the rotations accumulate into a curve |
| **Hardcover** | Rigid boards, decisive snap | The same strip renderer with the nesting collapsed to a single plane, a flatter camera and a harder gloss |
| **Slide** | Flat glide, lightest on battery | One transform on one element. No 3D, no strips, no per-frame shading |

Two things make it hold up under a 400-page book:

**Bitmaps never enter React state.** `PageSurface` is told a page *number*; the
canvas is adopted into the DOM imperatively and is never a React child. A
300-page book costs the same in reconciliation as a 3-page one.

**Nothing re-renders during a turn.** Every frame is a MotionValue written
straight to `transform` and `opacity`. No layout property is animated, so the
whole turn stays on the compositor.

The style you choose is independent of *how much* motion you want. `prefers-reduced-motion`
and the Motion setting simplify whichever style you picked — a hardcover still
swings, a slide still slides — rather than silently moving you to a different book.
If a device cannot provide WebGL, the premium style falls back to the strip
renderer on its own.

---

## Getting started

```bash
git clone https://github.com/himanshudev28/BookFlip-Folio-.git
cd BookFlip-Folio-
npm install
npm run dev
```

Then open the printed URL and drag a PDF onto the window.

| Script | What it does |
|---|---|
| `npm run dev` | Dev server with HMR |
| `npm run build` | Type-check, then production build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Types only, no emit |

> **Testing the PWA?** There is deliberately no service worker in `npm run dev` —
> a caching service worker during development is a reliable way to spend an
> afternoon looking at a change you have already made. On the dev server there is
> no manifest link and no service worker, so **the browser will never offer to
> install the app there**. Use `npm run build && npm run preview`, then look for
> the install icon in the address bar.

---

## Project structure

```
src/
├── components/
│   ├── reader/        The book: spread, sheets, ink, highlights, settings
│   ├── books/         The shelf: covers, cards, import drop zone
│   ├── discovery/     Open Library results
│   ├── landing/       Marketing hero
│   └── ui/            Buttons, sheets, fields, app shell
├── hooks/             One concern each; data hooks are live IndexedDB queries
├── lib/
│   ├── pdf/           pdf.js wrapper, bitmap cache, text layer
│   ├── gl/            The WebGL page-fold renderer
│   ├── db/            Dexie schema and one repo per table
│   ├── flip.ts        Page-turn styles, as data
│   ├── highlights/    Anchoring and repair
│   └── discovery/     Open Library client
├── pages/             One per route
├── styles/            Design tokens and the Tailwind bridge
└── types/             Domain types, mirroring the DB schema one-for-one
```

## Built with

**React 18** · **TypeScript** · **Vite 6** · **Tailwind CSS 4** · **Motion** ·
**pdf.js** · **Dexie** (IndexedDB) · **React Router** · **vite-plugin-pwa** (Workbox) ·
**lucide-react**

## Privacy

There is no server. The PDFs you import, the highlights you make and the position
you are reading from are written to IndexedDB on your own device and are never
transmitted anywhere.

The single exception is **Discover**, which queries the public Open Library API
when you search it. If you never open that page, Folio makes no network requests
of its own at all.

---

<div align="center">
<sub>Local-first. No account, no server, no tracking.</sub>
</div>
