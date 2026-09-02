import test from 'node:test'
import assert from 'node:assert/strict'
import { describeMarks, deriveTitle, filterNotes, parseTags, tagCounts } from './notes.ts'
import type { Note } from '../types/index.ts'

let seq = 0
function note(patch: Partial<Note> = {}): Note {
  seq += 1
  return {
    id: `n${seq}`,
    title: `Note ${seq}`,
    body: '',
    bookId: null,
    pageNumber: null,
    sourceTitle: '',
    sourceText: '',
    tags: [],
    createdAt: seq,
    updatedAt: seq,
    ...patch,
  }
}

/* --- titles -------------------------------------------------------------- */

test('a short note is its own title', () => {
  assert.equal(deriveTitle('Identity-based habits'), 'Identity-based habits')
})

test('a long note is titled by its first sentence', () => {
  const body =
    'Every action is a vote for the person you wish to become. That is the whole argument of the book.'
  assert.equal(deriveTitle(body), 'Every action is a vote for the person you wish to become.')
})

test('a long note with no sentence end is cut at a word, never mid-word', () => {
  const body = 'a'.repeat(10) + ' ' + 'systems thinking about compounding habits over long periods indeed'
  const title = deriveTitle(body)

  assert.ok(title.endsWith('…'))
  assert.ok(title.length <= 66)
  // The last real character before the ellipsis must end a word.
  assert.ok(body.startsWith(title.slice(0, -1)))
  assert.ok(body[title.length - 1] === ' ' || body.length === title.length - 1)
})

test('a note that is only whitespace still gets a name', () => {
  assert.equal(deriveTitle('   \n  '), 'Untitled note')
})

test('newlines and runs of spaces do not survive into the title', () => {
  assert.equal(deriveTitle('Two   words\n\nhere'), 'Two words here')
})

/* --- tags ---------------------------------------------------------------- */

test('tags are split, trimmed, unhashed and de-duplicated', () => {
  assert.deepEqual(parseTags(' habits, #systems ,habits\n identity '), [
    'habits',
    'systems',
    'identity',
  ])
})

test('an empty tag field is no tags, not one empty tag', () => {
  assert.deepEqual(parseTags('   ,, \n '), [])
})

test('tag counts are ordered by use, then alphabetically', () => {
  const counts = tagCounts([
    note({ tags: ['habits', 'systems'] }),
    note({ tags: ['habits'] }),
    note({ tags: ['design'] }),
  ])
  assert.deepEqual(counts, [
    { tag: 'habits', count: 2 },
    { tag: 'design', count: 1 },
    { tag: 'systems', count: 1 },
  ])
})

/* --- search -------------------------------------------------------------- */

test('search reaches the quote and the book, not just the note', () => {
  const notes = [
    note({ title: 'Identity', body: 'Votes for a self.' }),
    note({ title: 'Elsewhere', sourceText: 'You do not rise to the level of your goals.' }),
    note({ title: 'Third', sourceTitle: 'Atomic Habits' }),
    note({ title: 'Fourth', tags: ['systems'] }),
  ]

  assert.deepEqual(filterNotes(notes, 'RISE').map((n) => n.title), ['Elsewhere'])
  assert.deepEqual(filterNotes(notes, 'atomic').map((n) => n.title), ['Third'])
  assert.deepEqual(filterNotes(notes, 'systems').map((n) => n.title), ['Fourth'])
  assert.equal(filterNotes(notes, '   ').length, 4)
})

/* --- the sentence in the book-memory card -------------------------------- */

test('the memory line counts only what happened, and says nothing otherwise', () => {
  assert.equal(describeMarks(3, 1), 'You highlighted 3 passages and added 1 note.')
  assert.equal(describeMarks(1, 0), 'You highlighted 1 passage.')
  assert.equal(describeMarks(0, 2), 'You added 2 notes.')
  assert.equal(describeMarks(0, 0), null)
})
