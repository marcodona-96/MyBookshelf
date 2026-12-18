import { describe, expect, it } from 'vitest'
import { books, filterBooks, parseLibrary, setBookShelf } from './books'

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
