import { describe, expect, it } from 'vitest'
import { books, filterBooks, getReadingStatistics, MAX_MANUAL_COVER_BYTES, parseLibrary, setBookShelf } from './books'
import type { SavedBook } from './books'

describe('libreria personale', () => {
  it('parte vuota e mantiene progresso e valutazione nei passaggi di scaffale', () => {
    expect(parseLibrary(null)).toEqual({})
    const book = books[0]
    let library = setBookShelf({}, book, 'reading')
    library[book.id].progress = 42
    library[book.id].rating = 4
    library = setBookShelf(library, book, 'want')
    expect(library[book.id]).toMatchObject({ progress: 42, rating: 4, shelf: 'want' })
    library = setBookShelf(library, book, 'read')
    expect(library[book.id].progress).toBe(100)
    library = setBookShelf(library, book, 'reading')
    expect(library[book.id]).toMatchObject({ progress: 0, rating: 4 })
    expect(parseLibrary(JSON.stringify(library))).toEqual(library)
  })

  it.each([
    'null', '[]', '{"bad":{}}',
    JSON.stringify({ [books[0].id]: { book: books[0], shelf: 'wrong', progress: 0, rating: 0 } }),
    JSON.stringify({ [books[0].id]: { book: books[0], shelf: 'read', progress: 101, rating: 0 } }),
    JSON.stringify({ [books[0].id]: { book: { ...books[0], description: {} }, shelf: 'read', progress: 100, rating: 0 } }),
    JSON.stringify({ [books[0].id]: { book: { ...books[0], cover: 'javascript:alert(1)' }, shelf: 'want', progress: 0, rating: 0 } }),
  ])('rifiuta dati corrotti senza interpretarli come una libreria vuota: %s', raw => {
    expect(() => parseLibrary(raw)).toThrow()
  })

  it('rifiuta copertine locali non supportate, troppo grandi o associate a libri del catalogo', () => {
    const cases = [
      { id: 'manual:test', cover: 'data:image/svg+xml;base64,PHN2Zy8+' },
      { id: 'manual:test', cover: `data:image/png;base64,${'AAAA'.repeat(Math.ceil(MAX_MANUAL_COVER_BYTES / 3))}` },
      { id: books[0].id, cover: 'data:image/png;base64,AAAA' },
    ]
    for (const { id, cover } of cases) {
      const library = setBookShelf({}, { ...books[0], id, cover }, 'want')
      expect(() => parseLibrary(JSON.stringify(library))).toThrow('Il formato della libreria salvata non è valido')
    }
  })

  it('mantiene una data facoltativa cambiando scaffale e rileggendo il backup', () => {
    const book = books[0]
    const library = setBookShelf({}, book, 'reading')
    library[book.id].startedOn = '2024-02-29'
    const updated = setBookShelf(library, book, 'read')
    expect(parseLibrary(JSON.stringify(updated))[book.id]).toMatchObject({
      startedOn: '2024-02-29', shelf: 'read', progress: 100,
    })
  })

  it.each([
    { startedOn: '2025-02-29' },
    { finishedOn: '2025-01-03T00:00:00Z' },
    { startedOn: '2025-01-04', finishedOn: '2025-01-03' },
  ])('rifiuta date non valide o invertite nel backup: %j', dates => {
    const book = books[0]
    const library = { [book.id]: { book, shelf: 'read', progress: 100, rating: 0, ...dates } }
    expect(() => parseLibrary(JSON.stringify(library))).toThrow('Le date di lettura salvate non sono valide')
  })

  it('calcola il ritmo senza duplicare i giorni e separa mesi e generi dal ritmo', () => {
    const entry = (book: SavedBook['book'], fields: Partial<SavedBook> = {}): SavedBook => ({
      book, shelf: 'read', progress: 100, rating: 0, ...fields,
    })
    const [first, second, third, fourth, fifth, sixth] = books
    const stats = getReadingStatistics({
      [first.id]: entry(first, { startedOn: '2024-02-28', finishedOn: '2024-03-01' }),
      [second.id]: entry(second, { startedOn: '2024-03-01', finishedOn: '2024-03-02' }),
      [third.id]: entry(third, { startedOn: '2024-06-01', finishedOn: '2024-06-01' }),
      [fourth.id]: entry({ ...fourth, pages: undefined }, { startedOn: '2025-03-01', finishedOn: '2025-03-10' }),
      [fifth.id]: entry({ ...fifth, genre: 'Dal catalogo' }),
      [sixth.id]: entry(sixth, { shelf: 'reading', startedOn: '2024-01-01', finishedOn: '2024-01-02' }),
    })
    expect(stats.completed).toBe(5)
    expect(stats.pagesPerDay).toBe((336 + 320 + 416) / 5)
    expect(stats.monthlyCompletions).toEqual([0, 0, 3, 0, 0, 1, 0, 0, 0, 0, 0, 0])
    expect(stats.genres).toEqual([['Narrativa', 2], ['Crescita personale', 1], ['Fantasy', 1]])
  })

  it('filtra insieme genere e autore senza distinguere maiuscole e spazi', () => {
    expect(filterBooks(books, '  MILLER ', 'Fantasy').map(book => book.title)).toEqual(['Circe'])
    expect(filterBooks(books, 'Miller', 'Classici')).toEqual([])
  })

  it('conserva i vecchi libri e salva separatamente le nuove edizioni con i loro metadati', () => {
    const legacy = { ...books[0], id: '/works/OL123W' }
    const edition = { ...legacy, id: '/books/OL456M', workId: legacy.id, isbn: '9788831003384', publisher: 'Salani', language: 'it' }
    const library = setBookShelf(setBookShelf({}, legacy, 'read'), edition, 'want')
    const restored = parseLibrary(JSON.stringify(library))
    expect(Object.keys(restored)).toHaveLength(2)
    expect(restored[legacy.id].shelf).toBe('read')
    expect(restored[edition.id]).toMatchObject({ shelf: 'want', book: { isbn: edition.isbn, workId: legacy.id, publisher: 'Salani', language: 'it' } })
  })

  it('filtra la libreria locale per ISBN formattato ed equivalente, senza confondere le edizioni', () => {
    const exact = { ...books[0], isbn: '9788804376316' }
    const other = { ...exact, id: 'other-edition', isbn: '9788804378587' }
    expect(filterBooks([exact, other], 'ISBN-10: 8804-37631-7', 'Tutti')).toEqual([exact])
    expect(filterBooks([exact, other], '9788804376317', 'Tutti')).toEqual([])
    expect(filterBooks([exact], '9788804376316', 'Classici')).toEqual([])
  })
})
